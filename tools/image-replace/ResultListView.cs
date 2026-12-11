using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace WhiteImageReplace
{
    internal sealed class ResultListView : ListView
    {
        private const int WmPaint = 0x000F;
        private const int WmCancelMode = 0x001F;
        private const int WmHorizontalScroll = 0x0114;
        private const int WmVerticalScroll = 0x0115;
        private const int WmMouseMove = 0x0200;
        private const int WmLeftDown = 0x0201;
        private const int WmLeftUp = 0x0202;
        private const int WmLeftDoubleClick = 0x0203;
        private const int WmMouseWheel = 0x020A;
        private const int WmMouseHorizontalWheel = 0x020E;
        private const int WmPrintClient = 0x0318;
        private const int LvmGetHeader = 0x101F;
        private static readonly Color Border = Color.FromArgb(22, 110, 190);

        private bool tracking;
        private bool dragging;
        private Point start;
        private Rectangle itemArea;
        private Rectangle frame;

        public event Action<Rectangle> BoxSelected;
        public event Action<ListViewItem> ItemDoubleClicked;
        public event EventHandler ViewportChanged;

        public ResultListView()
        {
            DoubleBuffered = true;
        }

        protected override void WndProc(ref Message message)
        {
            switch (message.Msg)
            {
                case WmLeftDoubleClick:
                    var point = MousePoint(message.LParam);
                    if (Enabled && ItemsArea().Contains(point))
                    {
                        var hit = HitTest(point);
                        if (hit.Item != null && (hit.Location & ListViewHitTestLocations.StateImage) == 0)
                        {
                            ClearTracking();
                            Focus();
                            hit.Item.Focused = true;
                            hit.Item.Selected = true;
                            var handler = ItemDoubleClicked;
                            if (handler != null)
                                handler(hit.Item);
                            return;
                        }
                    }
                    goto case WmLeftDown;
                case WmLeftDown:
                    if (BeginTracking(MousePoint(message.LParam)))
                        return;
                    break;
                case WmMouseMove:
                    if (tracking)
                    {
                        MoveFrame(MousePoint(message.LParam));
                        return;
                    }
                    break;
                case WmLeftUp:
                    if (tracking)
                    {
                        Complete(MousePoint(message.LParam));
                        return;
                    }
                    break;
                case WmMouseWheel:
                case WmMouseHorizontalWheel:
                    if (tracking)
                        return;
                    break;
                case WmCancelMode:
                    ClearTracking();
                    break;
                case WmPaint:
                case WmPrintClient:
                    if (!frame.IsEmpty)
                    {
                        PaintWithFrame(ref message);
                        return;
                    }
                    break;
            }
            base.WndProc(ref message);
            if (message.Msg == WmPaint || message.Msg == WmMouseWheel || message.Msg == WmMouseHorizontalWheel
                || message.Msg == WmHorizontalScroll || message.Msg == WmVerticalScroll)
            {
                var handler = ViewportChanged;
                if (handler != null)
                    handler(this, EventArgs.Empty);
            }
        }

        protected override void OnMouseCaptureChanged(EventArgs args)
        {
            if (!Capture)
                ClearTracking();
            base.OnMouseCaptureChanged(args);
        }

        protected override bool ProcessCmdKey(ref Message message, Keys keyData)
        {
            if (tracking && keyData == Keys.Escape)
            {
                ClearTracking();
                return true;
            }
            return base.ProcessCmdKey(ref message, keyData);
        }

        private bool BeginTracking(Point point)
        {
            if (!Enabled || Items.Count == 0)
                return false;
            var area = ItemsArea();
            if (!area.Contains(point))
                return false;

            Focus();
            start = point;
            itemArea = area;
            tracking = true;
            Capture = true;
            return true;
        }

        private void MoveFrame(Point point)
        {
            var threshold = SystemInformation.DragSize;
            if (!dragging && Math.Abs(point.X - start.X) <= threshold.Width / 2 &&
                Math.Abs(point.Y - start.Y) <= threshold.Height / 2)
                return;

            dragging = true;
            point.X = Math.Min(itemArea.Right - 1, Math.Max(itemArea.Left, point.X));
            point.Y = Math.Min(itemArea.Bottom - 1, Math.Max(itemArea.Top, point.Y));
            var next = Rectangle.FromLTRB(Math.Min(start.X, point.X), Math.Min(start.Y, point.Y),
                Math.Max(start.X, point.X) + 1, Math.Max(start.Y, point.Y) + 1);
            if (frame == next)
                return;

            var invalid = frame.IsEmpty ? next : Rectangle.Union(frame, next);
            frame = next;
            Invalidate(invalid);
        }

        private void Complete(Point point)
        {
            MoveFrame(point);
            var box = frame;
            var origin = start;
            ClearTracking();
            if (!box.IsEmpty)
            {
                var handler = BoxSelected;
                if (handler != null)
                    handler(box);
                return;
            }

            // The native list starts its own drag loop on mouse-down. Apply simple clicks
            // only after we know this gesture did not become a rectangle.
            var hit = HitTest(point);
            if (hit.Item != HitTest(origin).Item)
                return;
            if (hit.Item == null)
            {
                SelectedIndices.Clear();
                return;
            }
            if (CheckBoxes && (hit.Location & ListViewHitTestLocations.StateImage) != 0)
                hit.Item.Checked = !hit.Item.Checked;
            else
            {
                hit.Item.Focused = true;
                hit.Item.Selected = true;
            }
        }

        private void ClearTracking()
        {
            if (!tracking)
                return;
            tracking = false;
            dragging = false;
            if (!frame.IsEmpty)
                Invalidate(frame);
            frame = Rectangle.Empty;
            if (Capture)
                Capture = false;
        }

        private void PaintWithFrame(ref Message message)
        {
            // Refresh the pixels under the complete overlay before applying transparency again.
            if (message.Msg == WmPaint && message.WParam == IntPtr.Zero)
                Invalidate(frame);
            base.WndProc(ref message);
            if (frame.IsEmpty || !IsHandleCreated)
                return;
            using (var graphics = message.WParam == IntPtr.Zero ? CreateGraphics() : Graphics.FromHdc(message.WParam))
            using (var fill = new SolidBrush(Color.FromArgb(34, Border)))
            using (var border = new Pen(Border))
            {
                graphics.SetClip(Rectangle.Intersect(itemArea, ClientRectangle));
                graphics.FillRectangle(fill, frame);
                graphics.DrawRectangle(border, frame.X, frame.Y, frame.Width - 1, frame.Height - 1);
            }
        }

        private Rectangle ItemsArea()
        {
            var area = ClientRectangle;
            if (View != View.Details || HeaderStyle == ColumnHeaderStyle.None)
                return area;
            IntPtr header = SendMessage(Handle, LvmGetHeader, IntPtr.Zero, IntPtr.Zero);
            NativeRectangle bounds;
            if (header == IntPtr.Zero || !GetWindowRect(header, out bounds))
                return area;
            int top = Math.Max(area.Top, PointToClient(new Point(bounds.Left, bounds.Bottom)).Y);
            return Rectangle.FromLTRB(area.Left, top, area.Right, area.Bottom);
        }

        private static Point MousePoint(IntPtr packed)
        {
            long value = packed.ToInt64();
            return new Point(unchecked((short)value), unchecked((short)(value >> 16)));
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct NativeRectangle
        {
            public int Left, Top, Right, Bottom;
        }

        [DllImport("user32.dll")]
        private static extern IntPtr SendMessage(IntPtr hwnd, int message, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern bool GetWindowRect(IntPtr hwnd, out NativeRectangle rectangle);
    }
}
