#define TRACE
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Diagnostics;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Timer = System.Windows.Forms.Timer;

namespace WhiteImageReplace
{
    internal sealed class ThumbnailView : IDisposable
    {
        private const int BatchSize = 6;
        private const int CacheSize = 64;
        private static readonly Color Background = Color.FromArgb(239, 244, 248);
        private static readonly Color Border = Color.FromArgb(190, 203, 215);

        private readonly ResultListView view;
        private readonly Timer timer;
        private readonly List<ListViewItem> owners = new List<ListViewItem>();
        private readonly HashSet<ListViewItem> unavailable = new HashSet<ListViewItem>();
        private ImageList images;
        private Task activeLoad;
        private int side;
        private int generation;

        public ThumbnailView(ResultListView view)
        {
            this.view = view;
            view.Alignment = ListViewAlignment.Top;
            timer = new Timer { Interval = 90 };
            timer.Tick += LoadVisible;
            view.ViewportChanged += Wake;
            view.SizeChanged += Wake;
            view.VisibleChanged += Wake;
            view.EnabledChanged += Wake;
        }

        public void SetSize(int size)
        {
            if (size == side)
                return;

            side = size;
            view.BeginUpdate();
            try
            {
                view.View = size == 0 ? View.Details : View.LargeIcon;
                RefreshItems();
            }
            finally
            {
                view.EndUpdate();
            }
        }

        public void RefreshItems()
        {
            Interlocked.Increment(ref generation);
            var previous = images;
            images = side == 0 ? null : CreateImages(side);
            view.LargeImageList = images;
            if (previous != null)
                previous.Dispose();
            owners.Clear();
            unavailable.Clear();
            if (images == null)
            {
                timer.Stop();
                return;
            }

            owners.Add(null); // The placeholder is always slot zero.
            foreach (ListViewItem item in view.Items)
                item.ImageIndex = 0;
            Wake(this, EventArgs.Empty);
        }

        private void Wake(object sender, EventArgs args)
        {
            if (images != null && activeLoad == null && view.Visible && view.Enabled && !view.IsDisposed)
                timer.Start();
        }

        private static ImageList CreateImages(int size)
        {
            var list = new ImageList { ColorDepth = ColorDepth.Depth32Bit, ImageSize = new Size(size, size) };
            // Once the native handle exists, the image list copies each bitmap on insertion.
            if (list.Handle == IntPtr.Zero)
            {
                list.Dispose();
                throw new InvalidOperationException("无法创建缩略图列表。");
            }
            using (var placeholder = new Bitmap(size, size))
            using (var canvas = Graphics.FromImage(placeholder))
            using (var border = new Pen(Border))
            {
                canvas.Clear(Background);
                int left = size / 4;
                int top = size / 3;
                canvas.DrawRectangle(border, left, top, size - 2 * left - 1, size - 2 * top - 1);
                list.Images.Add(placeholder);
            }
            return list;
        }

        private List<ListViewItem> VisibleItems()
        {
            var visible = new List<ListViewItem>();
            var client = view.ClientRectangle;
            int count = view.Items.Count;
            int first = 0;
            int end = count;
            // Large icons are auto-arranged across rows. Skip the scrolled-out rows.
            while (first < end)
            {
                int middle = first + (end - first) / 2;
                var icon = view.GetItemRect(middle, ItemBoundsPortion.Icon);
                if (icon.Bottom <= client.Top)
                    first = middle + 1;
                else
                    end = middle;
            }
            for (int i = first; i < count; i++)
            {
                var icon = view.GetItemRect(i, ItemBoundsPortion.Icon);
                if (icon.Top >= client.Bottom)
                    break;
                if (icon.IntersectsWith(client))
                    visible.Add(view.Items[i]);
            }
            return visible;
        }

        private async void LoadVisible(object sender, EventArgs args)
        {
            var requests = new List<ThumbnailRequest>();
            int current = generation;
            bool started = false;
            bool continueLoading = false;
            try
            {
                timer.Stop();
                if (activeLoad != null || images == null || !view.IsHandleCreated || !view.Visible || !view.Enabled)
                    return;
                foreach (var item in VisibleItems())
                {
                    var file = item.Tag as ImageFile;
                    if (item.ImageIndex == 0 && file != null && !unavailable.Contains(item))
                        requests.Add(new ThumbnailRequest(item, file));
                    if (requests.Count == BatchSize)
                        break;
                }
                if (requests.Count == 0)
                    return;

                int size = side;
                activeLoad = Task.Run(() =>
                {
                    foreach (var request in requests)
                    {
                        if (Volatile.Read(ref generation) != current)
                            break;
                        try
                        {
                            request.Bitmap = CreateThumbnail(request.File, size);
                        }
                        catch (Exception error)
                        {
                            if (!Batch.IsFileError(error))
                                Trace.TraceWarning("读取单张缩略图失败：{0}", error);
                        }
                    }
                });
                started = true;
                await activeLoad;
                continueLoading = true;
                if (generation != current || view.IsDisposed || !view.IsHandleCreated)
                    return;

                var visible = new HashSet<ListViewItem>(VisibleItems());
                foreach (var request in requests)
                {
                    if (!visible.Contains(request.Item))
                        continue;
                    if (request.Bitmap == null)
                        unavailable.Add(request.Item);
                    else
                        SetThumbnail(request.Item, request.Bitmap, visible);
                }
            }
            catch (Exception error)
            {
                Trace.TraceWarning("缩略图加载失败：{0}", error);
                if (generation == current)
                    foreach (var request in requests)
                        unavailable.Add(request.Item);
            }
            finally
            {
                foreach (var request in requests)
                {
                    if (request.Bitmap != null)
                        request.Bitmap.Dispose();
                }
                if (started)
                    activeLoad = null;
                if (continueLoading)
                    Wake(this, EventArgs.Empty);
            }
        }

        public async Task DrainAsync()
        {
            Interlocked.Increment(ref generation);
            timer.Stop();
            var load = activeLoad;
            if (load != null)
            {
                try { await load; }
                catch (Exception error) { Trace.TraceWarning("停止缩略图读取时遇到错误：{0}", error); }
            }
        }

        private void SetThumbnail(ListViewItem item, Bitmap bitmap, HashSet<ListViewItem> visible)
        {
            if (owners.Count < Math.Max(CacheSize, visible.Count + BatchSize))
            {
                images.Images.Add(bitmap);
                item.ImageIndex = owners.Count;
                owners.Add(item);
                return;
            }

            int slot = owners.FindIndex(1, owner => !visible.Contains(owner));
            if (slot < 0)
                return;
            owners[slot].ImageIndex = 0;
            owners[slot] = item;
            images.Images[slot] = bitmap;
            item.ImageIndex = slot;
        }

        private static Bitmap CreateThumbnail(ImageFile file, int size)
        {
            using (var preview = Batch.Preview(file, size - 10))
            {
                var thumbnail = new Bitmap(size, size);
                try
                {
                    using (var canvas = Graphics.FromImage(thumbnail))
                    using (var border = new Pen(Border))
                    {
                        int left = (size - preview.Width) / 2;
                        int top = (size - preview.Height) / 2;
                        canvas.Clear(Background);
                        canvas.DrawImageUnscaled(preview, left, top);
                        canvas.DrawRectangle(border, left - 1, top - 1, preview.Width + 1, preview.Height + 1);
                    }
                    return thumbnail;
                }
                catch
                {
                    thumbnail.Dispose();
                    throw;
                }
            }
        }

        public void Dispose()
        {
            Interlocked.Increment(ref generation);
            view.ViewportChanged -= Wake;
            view.SizeChanged -= Wake;
            view.VisibleChanged -= Wake;
            view.EnabledChanged -= Wake;
            timer.Dispose();
            if (images == null)
                return;
            if (!view.IsDisposed)
                view.LargeImageList = null;
            images.Dispose();
            images = null;
        }

        private sealed class ThumbnailRequest
        {
            public readonly ListViewItem Item;
            public readonly ImageFile File;
            public Bitmap Bitmap;

            public ThumbnailRequest(ListViewItem item, ImageFile file)
            {
                Item = item;
                File = file;
            }
        }
    }
}
