using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyTitle("净图替换")]
[assembly: AssemblyProduct("净图替换")]
[assembly: AssemblyVersion("0.2.17.0")]
[assembly: AssemblyFileVersion("0.2.17.0")]

namespace WhiteImageReplace
{
    internal static class Program
    {
        [STAThread]
        private static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new MainWindow(StartupFolder(args)));
        }

        /// <summary>
        /// 解析可选的启动参数：args[0] 若为已存在的目录，则作为初始扫描目录。
        /// 未传参或路径无效时返回 null，行为与原始版本完全一致（空白启动）。
        /// 由 AuraExplorer「效率工具箱 → 净图替换」传入当前浏览的文件夹路径。
        /// </summary>
        private static string StartupFolder(string[] args)
        {
            if (args == null || args.Length == 0)
                return null;
            string candidate = args[0];
            if (string.IsNullOrWhiteSpace(candidate))
                return null;
            candidate = candidate.Trim().Trim('"');
            try
            {
                candidate = Path.GetFullPath(candidate);
                return Directory.Exists(candidate) ? candidate : null;
            }
            catch
            {
                return null;
            }
        }
    }

    internal sealed class MainWindow : Form
    {
        private static readonly Color Ink = Color.FromArgb(25, 40, 55);
        private static readonly Color Muted = Color.FromArgb(76, 94, 111);
        private static readonly Color Canvas = Color.FromArgb(239, 244, 248);
        private static readonly Color Accent = Color.FromArgb(0, 96, 109);
        private static readonly Color Danger = Color.FromArgb(157, 49, 35);
        private readonly Button openFolder = MakeButton("选择文件夹", true);
        private readonly Button rescan = MakeButton("重新扫描");
        private readonly Button apply = MakeButton("搜索");
        private readonly Button groupRatios = MakeButton("比例分组");
        private readonly Button selectAll = MakeButton("勾选可替换项");
        private readonly Button clear = MakeButton("取消勾选");
        private readonly Button loadSource = MakeButton("选取替换图", true);
        private readonly Button replace = MakeButton("覆盖选中图片", true);
        private readonly Button showIssues = MakeButton("查看问题");
        private readonly Button enterDpi = MakeButton("填写 DPI");
        private readonly ContextMenuStrip resultMenu = new ContextMenuStrip();
        private readonly Button undo = MakeButton("撤销上次覆盖");
        private readonly Button stop = MakeButton("停止");
        private readonly CheckBox backupBeforeReplace = new CheckBox
        {
            Text = "覆盖前自动备份", AutoSize = true, Checked = false, Anchor = AnchorStyles.Left,
            Margin = new Padding(0, 0, 8, 0)
        };
        private readonly ComboBox resultView = new ComboBox
        {
            AccessibleName = "视图", DropDownStyle = ComboBoxStyle.DropDownList,
            Width = 88, Margin = new Padding(0, 2, 8, 0)
        };
        private readonly TextBox searchText = new TextBox { AccessibleName = "名称和厘米尺寸" };
        private readonly ComboBox folderRatios = new ComboBox
        {
            AccessibleName = "当前结果比例", DropDownStyle = ComboBoxStyle.DropDownList,
            AccessibleDescription = "按当前搜索条件统计比例，选择后在这些图片中继续筛选。",
            DropDownWidth = 280, DropDownHeight = 242
        };
        private readonly TextBox ratioTolerance = new TextBox
        {
            AccessibleName = "比例误差（%）", MaxLength = 12,
            Text = Batch.DefaultRatioTolerancePercent.ToString(CultureInfo.InvariantCulture)
        };
        private readonly TextBox overwriteTolerance = new TextBox
        {
            AccessibleName = "覆盖误差（%）", Text = "0", MaxLength = 12,
            Width = 46, Margin = new Padding(0, 2, 10, 0)
        };
        private readonly CheckBox exactSize = new CheckBox
        {
            Text = "按实际厘米尺寸", Dock = DockStyle.Fill, Margin = new Padding(0)
        };
        private readonly Label folderName = MakeLabel("请选择要扫描的文件夹", Muted);
        private readonly Label results = MakeLabel("图片列表", Ink);
        private readonly Label sourceName = MakeLabel("尚未选取图片", Ink);
        private readonly Label sourceSize = MakeLabel("", Muted);
        private readonly Label sourceRatio = MakeLabel("", Muted);
        private readonly Label status = MakeLabel("先选取一个文件夹，软件会读取其中的图片和子文件夹。", Muted);
        private readonly Label selection = MakeLabel("已勾选 0 张", Muted);
        private readonly PictureBox preview = new PictureBox
        {
            Dock = DockStyle.Fill, BackColor = Canvas, SizeMode = PictureBoxSizeMode.Zoom,
            AccessibleName = "替换图预览", Margin = new Padding(0, 12, 0, 12)
        };
        private readonly ResultListView pictures = new ResultListView
        {
            View = View.Details, CheckBoxes = true, FullRowSelect = true, Dock = DockStyle.Fill,
            HideSelection = false, MultiSelect = false, HeaderStyle = ColumnHeaderStyle.Nonclickable,
            ShowItemToolTips = true, AccessibleName = "搜索结果", Margin = new Padding(0)
        };
        private readonly ThumbnailView thumbnails;
        private List<ImageFile> images = new List<ImageFile>();
        private List<ImageFile> groupCandidates = new List<ImageFile>();
        private HashSet<string> activeRatioGroup;
        private List<string> issues = new List<string>();
        private string root;
        private ImageFile source;
        private int folderOpenRequest;
        private bool sourceDropReady;
        private bool busy;
        private bool pendingFilter;
        private bool updatingList;
        private decimal fallbackDpi;
        private bool folderMissingDpi;
        private bool overwriteToleranceValid = true;
        private decimal overwriteTolerancePercent;
        private int eligibleCount;
        private CancellationTokenSource replacementStop;
        private List<ReplacementBackup> undoBackups = new List<ReplacementBackup>();

        /// <summary>由启动参数传入的初始扫描目录，null 表示不自动扫描。</summary>
        private readonly string initialFolder;

        public MainWindow() : this(null)
        {
        }

        public MainWindow(string startupFolder)
        {
            initialFolder = startupFolder;
            Text = "净图替换";
            Font = new Font("Microsoft YaHei UI", 9.5f);
            BackColor = Canvas;
            ForeColor = Ink;
            AutoScaleMode = AutoScaleMode.Dpi;
            MinimumSize = new Size(850, 580);
            ClientSize = new Size(1060, 690);
            StartPosition = FormStartPosition.CenterScreen;

            thumbnails = new ThumbnailView(pictures);
            pictures.Columns.Add("文件名", 160);
            pictures.Columns.Add("位置", 150);
            pictures.Columns.Add("尺寸（cm）", 112);
            pictures.Columns.Add("比例", 70);
            pictures.Columns.Add("可覆盖", 88);
            pictures.Resize += (sender, args) =>
            {
                int otherColumns = pictures.Columns[0].Width + pictures.Columns[2].Width
                    + pictures.Columns[3].Width + pictures.Columns[4].Width;
                pictures.Columns[1].Width = Math.Max(62,
                    pictures.ClientSize.Width - otherColumns - SystemInformation.VerticalScrollBarWidth - 2);
            };

            var layout = Table(1);
            layout.Padding = new Padding(20, 15, 20, 12);
            layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 66));
            layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 53));
            layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 95));
            layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 66));
            layout.Controls.Add(Heading(), 0, 0);
            layout.Controls.Add(FolderBar(), 0, 1);
            layout.Controls.Add(FilterBar(), 0, 2);
            layout.Controls.Add(Content(), 0, 3);
            layout.Controls.Add(StatusBar(), 0, 4);
            Controls.Add(layout);

            int[] iconSizes = { 0, 48, 80, 128, 224 };
            resultView.Items.AddRange(new object[] { "详细信息", "小图标", "中图标", "大图标", "超大图标" });
            resultView.SelectedIndexChanged += (sender, args) =>
                thumbnails.SetSize(iconSizes[resultView.SelectedIndex]);
            resultView.SelectedIndex = 2;
            folderRatios.Items.Add(new FolderRatioCount(null, 0, "全部比例"));
            folderRatios.SelectedIndex = 0;
            folderRatios.SelectionChangeCommitted += (sender, args) => SelectFolderRatio();
            openFolder.Click += async (sender, args) => await PickFolder();
            rescan.Click += async (sender, args) => await ScanFolder(root);
            apply.Click += (sender, args) => Search();
            groupRatios.Click += (sender, args) => ShowRatioGroups();
            loadSource.Click += async (sender, args) => await PickSource();
            replace.Click += async (sender, args) => await ReplaceSelected();
            undo.Click += async (sender, args) => await UndoLastReplacement();
            stop.Click += (sender, args) =>
            {
                if (replacementStop == null)
                    return;
                replacementStop.Cancel();
                status.Text = "正在停止，等待当前图片写完…";
                RefreshControls();
            };
            showIssues.Click += (sender, args) => ShowIssues();
            enterDpi.Click += (sender, args) => EditFallbackDpi();
            selectAll.Click += (sender, args) => CheckAll(true);
            clear.Click += (sender, args) => CheckAll(false);
            pictures.BoxSelected += ApplyBoxSelection;
            pictures.ItemDoubleClicked += ShowResultPreview;
            var viewImage = resultMenu.Items.Add("查看大图");
            var openLocation = resultMenu.Items.Add("打开所在文件夹");
            viewImage.Click += (sender, args) => ShowResultPreview(resultMenu.Tag as ListViewItem);
            openLocation.Click += async (sender, args) =>
            {
                var item = resultMenu.Tag as ListViewItem;
                if (!busy && item != null && item.ListView == pictures)
                    await OpenResultFolder((ImageFile)item.Tag);
            };
            resultMenu.Opening += (sender, args) =>
            {
                var item = ResultAt(pictures.PointToClient(Control.MousePosition));
                resultMenu.Tag = item;
                args.Cancel = item == null;
                if (item != null)
                {
                    item.Focused = true;
                    item.Selected = true;
                }
            };
            pictures.ContextMenuStrip = resultMenu;
            foreach (var field in new[] { searchText, ratioTolerance })
            {
                field.TextChanged += (sender, args) => MarkFilterPending();
                field.KeyDown += (sender, args) =>
                {
                    if (args.KeyCode == Keys.Enter && apply.Enabled)
                    {
                        Search();
                        args.SuppressKeyPress = true;
                    }
                };
            }
            overwriteTolerance.TextChanged += (sender, args) => UpdateOverwriteTolerance();
            exactSize.CheckedChanged += (sender, args) => MarkFilterPending();
            pictures.ItemCheck += (sender, args) =>
            {
                if (args.NewValue == CheckState.Checked &&
                    !CanReplace((ImageFile)pictures.Items[args.Index].Tag))
                    args.NewValue = CheckState.Unchecked;
            };
            pictures.ItemChecked += (sender, args) =>
            {
                if (!updatingList)
                    RefreshControls();
            };
            FormClosing += (sender, args) =>
            {
                if (busy)
                    args.Cancel = true;
            };
            FormClosed += (sender, args) =>
            {
                resultMenu.Dispose();
                thumbnails.Dispose();
                if (preview.Image != null)
                    preview.Image.Dispose();
            };
            RefreshControls();

            // 启动参数带了有效目录：窗口首次显示后自动加载并扫描（不阻塞构造）
            if (!string.IsNullOrEmpty(initialFolder))
            {
                string folder = initialFolder;
                Shown += async (sender, args) => await ScanFolder(folder);
            }
        }

        private static TableLayoutPanel Table(int columns)
        {
            return new TableLayoutPanel
            {
                Dock = DockStyle.Fill, ColumnCount = columns, Margin = new Padding(0),
                GrowStyle = TableLayoutPanelGrowStyle.AddRows
            };
        }

        private static Label MakeLabel(string text, Color color)
        {
            return new Label
            {
                Text = text, ForeColor = color, Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleLeft,
                AutoEllipsis = true, Margin = new Padding(0)
            };
        }

        private static Button MakeButton(string text, bool primary = false)
        {
            var button = new Button
            {
                Text = text, AutoSize = true, MinimumSize = new Size(78, 30),
                Margin = new Padding(0, 0, 8, 0), Anchor = AnchorStyles.Left
            };
            if (primary)
            {
                button.FlatStyle = FlatStyle.Flat;
                button.FlatAppearance.BorderColor = Accent;
                button.BackColor = Accent;
                button.ForeColor = Color.White;
            }
            return button;
        }

        private static FlowLayoutPanel Horizontal()
        {
            return new FlowLayoutPanel { Dock = DockStyle.Fill, WrapContents = false, Margin = new Padding(0) };
        }

        private Control Heading()
        {
            var heading = Table(1);
            heading.RowStyles.Add(new RowStyle(SizeType.Absolute, 39));
            heading.RowStyles.Add(new RowStyle(SizeType.Absolute, 21));
            var title = MakeLabel("净图替换", Ink);
            title.Font = new Font(Font.FontFamily, 21f, FontStyle.Bold);
            heading.Controls.Add(title, 0, 0);
            heading.Controls.Add(MakeLabel("搜索纯白底图，按原尺寸批量替换画面", Muted), 0, 1);
            return heading;
        }

        private Control FolderBar()
        {
            var bar = Table(3);
            bar.BackColor = Color.White;
            bar.Padding = new Padding(10, 5, 5, 5);
            bar.Margin = new Padding(0, 0, 0, 6);
            bar.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            bar.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            bar.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            bar.Controls.Add(openFolder, 0, 0);
            bar.Controls.Add(folderName, 1, 0);
            bar.Controls.Add(rescan, 2, 0);
            return bar;
        }

        private static Control Field(string label, Control input, Control extra = null)
        {
            var field = Table(1);
            field.Margin = new Padding(0, 0, 12, 0);
            field.RowStyles.Add(new RowStyle(SizeType.Absolute, 23));
            field.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            input.Dock = DockStyle.Fill;
            input.Margin = new Padding(0, 2, 0, 0);
            field.Controls.Add(MakeLabel(label, Ink), 0, 0);
            field.Controls.Add(input, 0, 1);
            if (extra != null)
            {
                field.RowStyles.Add(new RowStyle(SizeType.Absolute, 24));
                field.Controls.Add(extra, 0, 2);
            }
            return field;
        }

        private Control FilterBar()
        {
            var bar = Table(4);
            bar.BackColor = Color.White;
            bar.Padding = new Padding(10, 5, 5, 3);
            bar.Margin = new Padding(0, 0, 0, 8);
            bar.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            bar.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 112));
            bar.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 244));
            bar.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 88));
            bar.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            bar.Controls.Add(Field("名称和参考尺寸，如 终端 底铺 115x50", searchText, exactSize), 0, 0);
            bar.Controls.Add(Field("比例误差（%）", ratioTolerance), 1, 0);
            bar.Controls.Add(Field("当前结果比例", folderRatios), 2, 0);
            apply.Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right;
            apply.Margin = new Padding(0, 23, 8, 0);
            bar.Controls.Add(apply, 3, 0);
            return bar;
        }

        private Control Content()
        {
            var content = Table(2);
            content.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            content.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 240));
            var list = Table(1);
            list.BackColor = Color.White;
            list.Padding = new Padding(10, 4, 10, 8);
            list.Margin = new Padding(0, 0, 9, 0);
            list.RowStyles.Add(new RowStyle(SizeType.Absolute, 40));
            list.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            var listHeader = Table(2);
            listHeader.RowCount = 2;
            listHeader.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            listHeader.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            listHeader.RowStyles.Add(new RowStyle(SizeType.Absolute, 40));
            listHeader.RowStyles.Add(new RowStyle(SizeType.Absolute, 0));
            var actions = Horizontal();
            actions.AutoSize = true;
            actions.Padding = new Padding(0, 4, 0, 0);
            actions.Controls.Add(new Label
            {
                Text = "覆盖误差%", AutoSize = true, ForeColor = Ink, Margin = new Padding(0, 6, 4, 0)
            });
            actions.Controls.Add(overwriteTolerance);
            actions.Controls.Add(resultView);
            actions.Controls.Add(groupRatios);
            actions.Controls.Add(selectAll);
            actions.Controls.Add(clear);
            listHeader.Controls.Add(results, 0, 0);
            listHeader.Controls.Add(actions, 1, 0);
            bool wrapped = false;
            list.SizeChanged += (sender, args) =>
            {
                bool wrap = list.ClientSize.Width - list.Padding.Horizontal < actions.GetPreferredSize(Size.Empty).Width + 160;
                if (wrap == wrapped)
                    return;
                wrapped = wrap;
                listHeader.SuspendLayout();
                listHeader.SetColumnSpan(results, wrap ? 2 : 1);
                listHeader.SetCellPosition(actions, new TableLayoutPanelCellPosition(wrap ? 0 : 1, wrap ? 1 : 0));
                listHeader.SetColumnSpan(actions, wrap ? 2 : 1);
                listHeader.RowStyles[0].Height = wrap ? 26 : 40;
                listHeader.RowStyles[1].Height = wrap ? 37 : 0;
                list.RowStyles[0].Height = wrap ? 63 : 40;
                listHeader.ResumeLayout();
            };
            list.Controls.Add(listHeader, 0, 0);
            list.Controls.Add(pictures, 0, 1);
            content.Controls.Add(list, 0, 0);

            var sourcePanel = Table(1);
            sourcePanel.BackColor = Color.White;
            sourcePanel.Padding = new Padding(12, 9, 12, 8);
            sourcePanel.RowStyles.Add(new RowStyle(SizeType.Absolute, 28));
            sourcePanel.RowStyles.Add(new RowStyle(SizeType.Absolute, 36));
            sourcePanel.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            sourcePanel.RowStyles.Add(new RowStyle(SizeType.Absolute, 27));
            sourcePanel.RowStyles.Add(new RowStyle(SizeType.Absolute, 27));
            sourcePanel.Controls.Add(MakeLabel("替换图", Ink), 0, 0);
            sourcePanel.Controls.Add(loadSource, 0, 1);
            sourcePanel.Controls.Add(preview, 0, 2);
            sourcePanel.Controls.Add(sourceName, 0, 3);
            var metrics = Table(2);
            metrics.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            metrics.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            sourceSize.AccessibleName = "替换图尺寸（厘米）";
            sourceRatio.AccessibleName = "替换图宽高比";
            sourceRatio.AutoSize = true;
            sourceRatio.TextAlign = ContentAlignment.MiddleRight;
            metrics.Controls.Add(sourceSize, 0, 0);
            metrics.Controls.Add(sourceRatio, 1, 0);
            sourcePanel.Controls.Add(metrics, 0, 4);
            preview.Paint += DrawSourceDropArea;
            EnableSourceDrop(sourcePanel);
            content.Controls.Add(sourcePanel, 1, 0);
            return content;
        }

        private void EnableSourceDrop(Control control)
        {
            control.AllowDrop = true;
            control.DragEnter += UpdateSourceDrop;
            control.DragOver += UpdateSourceDrop;
            control.DragLeave += (sender, args) => ShowSourceDrop(false);
            control.DragDrop += async (sender, args) =>
            {
                string path = SourceDropPath(args);
                args.Effect = path == null ? DragDropEffects.None : DragDropEffects.Copy;
                ShowSourceDrop(false);
                if (path != null)
                    await LoadSource(path);
            };
            foreach (Control child in control.Controls)
                EnableSourceDrop(child);
        }

        private string SourceDropPath(DragEventArgs args)
        {
            if (busy || args.Data == null || (args.AllowedEffect & DragDropEffects.Copy) == 0)
                return null;

            try
            {
                if (!args.Data.GetDataPresent(DataFormats.FileDrop, false))
                    return null;
                var files = args.Data.GetData(DataFormats.FileDrop, false) as string[];
                return files != null && files.Length == 1 && Batch.SupportsImageFile(files[0]) ? files[0] : null;
            }
            catch (ExternalException)
            {
                return null;
            }
            catch (ArgumentException)
            {
                return null;
            }
        }

        private void UpdateSourceDrop(object sender, DragEventArgs args)
        {
            bool accepted = SourceDropPath(args) != null;
            args.Effect = accepted ? DragDropEffects.Copy : DragDropEffects.None;
            ShowSourceDrop(accepted);
        }

        private void ShowSourceDrop(bool ready)
        {
            if (sourceDropReady == ready)
                return;
            sourceDropReady = ready;
            preview.BackColor = ready ? Color.FromArgb(222, 239, 239) : Canvas;
            preview.Invalidate();
        }

        private void DrawSourceDropArea(object sender, PaintEventArgs args)
        {
            if (preview.Image == null)
            {
                TextRenderer.DrawText(args.Graphics, sourceDropReady ? "松开以选取替换图" : "拖入一张图片",
                    Font, preview.ClientRectangle, sourceDropReady ? Accent : Muted,
                    TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
            }
            if (sourceDropReady)
            {
                var rect = preview.ClientRectangle;
                using (var border = new Pen(Accent))
                    args.Graphics.DrawRectangle(border, rect.X, rect.Y, rect.Width - 1, rect.Height - 1);
            }
        }

        private Control StatusBar()
        {
            var bar = Table(8);
            bar.RowStyles.Add(new RowStyle(SizeType.Absolute, 24));
            bar.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            bar.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            bar.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            bar.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            bar.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 118));
            bar.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            bar.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            bar.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            bar.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            replace.BackColor = Danger;
            replace.FlatAppearance.BorderColor = Danger;
            replace.MinimumSize = new Size(126, 32);
            replace.Margin = new Padding(0);
            bar.Controls.Add(status, 0, 0);
            bar.SetColumnSpan(status, 8);
            bar.Controls.Add(enterDpi, 1, 1);
            bar.Controls.Add(showIssues, 2, 1);
            bar.Controls.Add(selection, 3, 1);
            bar.Controls.Add(backupBeforeReplace, 4, 1);
            bar.Controls.Add(undo, 5, 1);
            bar.Controls.Add(stop, 6, 1);
            bar.Controls.Add(replace, 7, 1);
            return bar;
        }

        private bool CanReplace(ImageFile file)
        {
            return overwriteToleranceValid && Batch.CanReplace(source, file, overwriteTolerancePercent);
        }

        private void UpdateOverwriteTolerance()
        {
            decimal percent;
            overwriteToleranceValid = TryReadPercent(overwriteTolerance.Text, 0, out percent);
            overwriteTolerancePercent = percent;
            eligibleCount = 0;
            updatingList = true;
            pictures.BeginUpdate();
            try
            {
                foreach (ListViewItem item in pictures.Items)
                {
                    if (UpdateItemEligibility(item))
                        eligibleCount++;
                    else if (item.Checked)
                        item.Checked = false;
                }
            }
            finally
            {
                pictures.EndUpdate();
                updatingList = false;
            }
            RefreshResultCount();
            if (!overwriteToleranceValid)
                ShowEligibilityStatus();
            else if (pendingFilter)
                status.Text = "搜索条件已修改，点击「搜索」更新结果。";
            else if (pictures.Items.Count > 0)
                ShowEligibilityStatus();
            else if (root != null)
                status.Text = "覆盖误差已更新。";
            else
                status.Text = "先选取一个文件夹，软件会读取其中的图片和子文件夹。";
            RefreshControls();
        }

        private bool UpdateItemEligibility(ListViewItem item)
        {
            var file = (ImageFile)item.Tag;
            bool allowed = CanReplace(file);
            string availability = !overwriteToleranceValid ? "误差无效"
                : source == null ? "待选图" : Batch.SamePath(source, file) ? "替换图"
                : !allowed ? "比例不同" : Batch.SameRatio(source, file) ? "是" : "是（近似）";
            item.SubItems[4].Text = availability;
            item.ForeColor = allowed || source == null ? Ink : Muted;
            string size = item.SubItems[2].Text;
            item.ToolTipText = Batch.RelativePath(root, file.Path) + Environment.NewLine
                + (size == "缺少 DPI" ? file.Width + " × " + file.Height + " px" : size + " cm")
                + "  ·  " + item.SubItems[3].Text + "  ·  可覆盖 " + availability;
            return allowed;
        }

        private void RefreshResultCount()
        {
            if (root == null)
                return;
            results.Text = (activeRatioGroup == null ? "结果 " : "分组结果 ") + pictures.Items.Count + " 张";
            if (source != null || !overwriteToleranceValid)
                results.Text += "  ·  可覆盖 " + eligibleCount + " 张";
        }

        private void ShowEligibilityStatus()
        {
            if (!overwriteToleranceValid)
                status.Text = "覆盖误差请输入大于或等于 0 的数值，例如 0.5。";
            else if (source == null)
                status.Text = "选取替换图后，软件会标出可覆盖的底图。";
            else if (eligibleCount == 0)
                status.Text = "搜索结果中没有符合覆盖误差的底图。";
            else
                status.Text = "勾选要覆盖的底图，可先核对右侧预览。";
        }

        private void MarkFilterPending()
        {
            activeRatioGroup = null;
            pendingFilter = true;
            status.Text = "搜索条件已修改，点击「搜索」更新结果。";
            RefreshControls();
        }

        private void RefreshControls()
        {
            bool ready = !busy && root != null;
            bool current = ready && !pendingFilter;
            openFolder.Enabled = !busy;
            rescan.Enabled = ready;
            apply.Enabled = ready;
            groupRatios.Enabled = current && (groupCandidates.Count > 0 || activeRatioGroup != null || folderRatios.SelectedIndex > 0);
            loadSource.Enabled = !busy;
            overwriteTolerance.Enabled = !busy;
            searchText.Enabled = ratioTolerance.Enabled = exactSize.Enabled = ready;
            folderRatios.Enabled = current && groupCandidates.Count > 0;
            pictures.Enabled = current;
            int checkedCount = pictures.CheckedItems.Count;
            selectAll.Enabled = current && overwriteToleranceValid && eligibleCount > checkedCount;
            clear.Enabled = current && checkedCount > 0;
            replace.Enabled = current && overwriteToleranceValid && checkedCount > 0;
            backupBeforeReplace.Enabled = !busy;
            undo.Enabled = !busy && undoBackups.Count > 0;
            stop.Visible = replacementStop != null;
            stop.Enabled = replacementStop != null && !replacementStop.IsCancellationRequested;
            replace.BackColor = replace.Enabled ? Danger : Canvas;
            replace.FlatAppearance.BorderColor = replace.Enabled ? Danger : Canvas;
            showIssues.Visible = issues.Count > 0;
            showIssues.Enabled = !busy;
            enterDpi.Visible = folderMissingDpi || (source != null && source.Resolution == null);
            enterDpi.Enabled = !busy;
            selection.Text = "已勾选 " + checkedCount + " 张";
            UseWaitCursor = busy;
        }

        private async Task PickFolder()
        {
            try
            {
                string folder = FolderPicker.Open(Handle);
                if (folder != null)
                    await ScanFolder(folder);
            }
            catch (COMException error)
            {
                ShowError("无法打开文件夹选择器", error);
            }
        }

        private async Task ScanFolder(string folder)
        {
            busy = true;
            status.Text = "正在扫描文件夹和子文件夹…";
            RefreshControls();
            try
            {
                var scanIssues = new List<string>();
                var previous = string.Equals(root, folder, StringComparison.OrdinalIgnoreCase) ? images : null;
                var scan = await Task.Run(() => Batch.Scan(folder, scanIssues, previous));
                if (previous == null)
                    ApplyRatioGroup(null);
                root = folder;
                folderName.Text = folder;
                issues = scanIssues;
                images = scan;
                folderMissingDpi = images.Any(file => file.Resolution == null);
                pictures.Items.Clear();
                if (!Search())
                {
                    groupCandidates.Clear();
                    RefreshFolderRatios();
                    RefreshResultCount();
                }
            }
            catch (Exception error)
            {
                ShowError("扫描失败", error);
            }
            finally
            {
                busy = false;
                RefreshControls();
            }
        }

        private string SelectedFolderRatioKey()
        {
            var selected = folderRatios.SelectedItem as FolderRatioCount;
            return selected == null ? null : selected.Key;
        }

        private void RefreshFolderRatios()
        {
            string selectedKey = SelectedFolderRatioKey();
            var groups = Batch.CountFolderRatios(groupCandidates);
            folderRatios.BeginUpdate();
            try
            {
                folderRatios.Items.Clear();
                folderRatios.Items.Add(new FolderRatioCount(null, groupCandidates.Count,
                    "全部比例 * " + groupCandidates.Count + " 张 * " + groups.Count + " 种"));
                folderRatios.Items.AddRange(groups.ToArray());
                int selected = groups.FindIndex(group => group.Key == selectedKey);
                folderRatios.SelectedIndex = selected + 1;
            }
            finally
            {
                folderRatios.EndUpdate();
            }
        }

        private void SelectFolderRatio()
        {
            decimal tolerancePercent;
            if (busy || pendingFilter || !TryReadTolerance(out tolerancePercent))
                return;
            activeRatioGroup = null;
            ShowSearchResults(tolerancePercent);
        }

        private bool TryReadTolerance(out decimal percent)
        {
            return TryReadPercent(ratioTolerance.Text, Batch.DefaultRatioTolerancePercent, out percent);
        }

        private static bool TryReadPercent(string text, decimal defaultValue, out decimal percent)
        {
            string input = text.Trim();
            if (input.Length == 0)
            {
                percent = defaultValue;
                return true;
            }
            if (input.EndsWith("%", StringComparison.Ordinal) || input.EndsWith("％", StringComparison.Ordinal))
                input = input.Substring(0, input.Length - 1).TrimEnd();
            return decimal.TryParse(input, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out percent)
                && percent >= 0;
        }

        private bool Search()
        {
            string keyword;
            decimal widthCm, heightCm;
            if (!SearchQuery.TryParse(searchText.Text, out keyword, out widthCm, out heightCm))
            {
                status.Text = "请输入完整尺寸或比例，例如「终端 底铺 115x50」或「1.00:0.43」。";
                searchText.Focus();
                return false;
            }
            decimal tolerancePercent;
            if (!TryReadTolerance(out tolerancePercent))
            {
                status.Text = "比例误差请输入大于或等于 0 的数值，例如 0.5。";
                ratioTolerance.Focus();
                return false;
            }
            decimal dpi = fallbackDpi;
            bool useReferenceRatio = !exactSize.Checked && widthCm > 0;
            decimal exactWidth = exactSize.Checked ? widthCm : 0;
            decimal exactHeight = exactSize.Checked ? heightCm : 0;
            groupCandidates = images.Where(file =>
                    Batch.Matches(file, root, keyword, exactWidth, exactHeight, 0, 0, dpi)
                    && (!useReferenceRatio || Batch.MatchesReferenceRatio(file, widthCm, heightCm, tolerancePercent)))
                .ToList();
            RefreshFolderRatios();
            pendingFilter = false;
            ShowSearchResults(tolerancePercent);
            if (pictures.Items.Count == 0 && exactWidth > 0 && dpi == 0 && folderMissingDpi)
                status.Text = "没有匹配项。部分图片缺少 DPI，可填写后再搜索。";
            return true;
        }

        private void ShowSearchResults(decimal tolerancePercent)
        {
            var folderRatio = folderRatios.SelectedItem as FolderRatioCount;
            eligibleCount = 0;
            updatingList = true;
            pictures.BeginUpdate();
            try
            {
                pictures.Items.Clear();
                foreach (var file in groupCandidates)
                {
                    bool inRatio = activeRatioGroup != null ? activeRatioGroup.Contains(file.Path)
                        : folderRatio == null || Batch.MatchesRatio(file, folderRatio.Width, folderRatio.Height,
                            true, tolerancePercent);
                    if (!inRatio)
                        continue;
                    string name = Path.GetFileName(file.Path);
                    string location = Path.GetDirectoryName(Batch.RelativePath(root, file.Path));
                    string sizeLabel = Batch.SizeLabel(file, fallbackDpi);
                    string ratioLabel = Batch.NormalizedRatioLabel(file);
                    var item = new ListViewItem(new[]
                    {
                        name, string.IsNullOrEmpty(location) ? "当前文件夹" : location,
                        sizeLabel, ratioLabel, ""
                    }) { Tag = file };
                    if (UpdateItemEligibility(item))
                        eligibleCount++;
                    pictures.Items.Add(item);
                }
            }
            finally
            {
                pictures.EndUpdate();
                updatingList = false;
            }
            thumbnails.RefreshItems();

            RefreshResultCount();
            if (pictures.Items.Count == 0)
                status.Text = "没有找到符合条件的图片。";
            else
                ShowEligibilityStatus();
            RefreshControls();
        }

        private void ShowRatioGroups()
        {
            decimal tolerancePercent;
            if (!TryReadTolerance(out tolerancePercent))
                return;
            var groups = Batch.GroupByRatio(groupCandidates, tolerancePercent);
            decimal dpi = fallbackDpi;
            using (var dialog = new Form
            {
                Text = "比例分组", StartPosition = FormStartPosition.CenterParent, Size = new Size(690, 420),
                MinimizeBox = false, MaximizeBox = false, Font = Font, MinimumSize = new Size(620, 300)
            })
            {
                var layout = Table(1);
                layout.Padding = new Padding(12);
                layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 30));
                layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
                layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 39));
                string summary = groups.Count == 0 ? "当前范围内没有可成组的图片。"
                    : "找到 " + groups.Count + " 组。每组至少 2 张，方向相同，比例误差不超过 "
                        + tolerancePercent.ToString(CultureInfo.InvariantCulture) + "%。";
                layout.Controls.Add(MakeLabel(summary, Ink), 0, 0);

                var list = new ListView
                {
                    View = View.Details, Dock = DockStyle.Fill, FullRowSelect = true,
                    HideSelection = false, MultiSelect = false, AccessibleName = "比例分组结果"
                };
                list.Columns.Add("图片数", 76);
                list.Columns.Add("方向", 60);
                list.Columns.Add("宽高比约为", 120);
                list.Columns.Add("尺寸示例", 355);
                foreach (var group in groups)
                {
                    var anchor = group[0];
                    string direction = anchor.Width == anchor.Height ? "方图"
                        : anchor.Width > anchor.Height ? "横图" : "竖图";
                    var sizes = group.Select(file =>
                    {
                        if (file.Resolution == null && dpi <= 0)
                            return file.Width + " × " + file.Height + " px";
                        return Batch.SizeLabel(file, dpi) + " cm";
                    }).Distinct().Take(3);
                    list.Items.Add(new ListViewItem(new[] { group.Count + " 张", direction,
                        Batch.NormalizedRatioLabel(anchor), string.Join("、", sizes) }) { Tag = group });
                }
                layout.Controls.Add(list, 0, 1);

                var actions = Horizontal();
                actions.Padding = new Padding(0, 6, 0, 0);
                actions.FlowDirection = FlowDirection.RightToLeft;
                var close = MakeButton("关闭");
                close.DialogResult = DialogResult.Cancel;
                var all = MakeButton("显示全部比例");
                all.DialogResult = DialogResult.Ignore;
                var show = MakeButton("查看此组", true);
                show.DialogResult = DialogResult.OK;
                show.Enabled = false;
                list.SelectedIndexChanged += (sender, args) => show.Enabled = list.SelectedItems.Count == 1;
                list.DoubleClick += (sender, args) =>
                {
                    if (show.Enabled)
                        dialog.DialogResult = DialogResult.OK;
                };
                actions.Controls.Add(close);
                actions.Controls.Add(show);
                actions.Controls.Add(all);
                layout.Controls.Add(actions, 0, 2);
                dialog.AcceptButton = show;
                dialog.CancelButton = close;
                dialog.Controls.Add(layout);

                var result = dialog.ShowDialog(this);
                if (result == DialogResult.OK && list.SelectedItems.Count == 1)
                {
                    ApplyRatioGroup((List<ImageFile>)list.SelectedItems[0].Tag);
                    Search();
                }
                else if (result == DialogResult.Ignore)
                {
                    ApplyRatioGroup(null);
                    Search();
                }
            }
        }

        private void ApplyRatioGroup(List<ImageFile> group)
        {
            folderRatios.SelectedIndex = 0;
            activeRatioGroup = group == null ? null : new HashSet<string>(group.Select(file => file.Path),
                StringComparer.OrdinalIgnoreCase);
        }

        private void EditFallbackDpi()
        {
            using (var dialog = new Form
            {
                Text = "填写 DPI", StartPosition = FormStartPosition.CenterParent, Size = new Size(440, 166),
                FormBorderStyle = FormBorderStyle.FixedDialog, Font = Font, ShowInTaskbar = false,
                MinimizeBox = false, MaximizeBox = false
            })
            {
                var layout = Table(1);
                layout.Padding = new Padding(12);
                layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 26));
                layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 28));
                layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 38));
                var hint = MakeLabel("仅用于缺少 DPI 的图片。留空可清除。", Muted);
                var input = new TextBox
                {
                    Dock = DockStyle.Fill, AccessibleName = "缺少 DPI 时使用", MaxLength = 12,
                    Text = fallbackDpi == 0 ? "" : fallbackDpi.ToString(CultureInfo.InvariantCulture)
                };
                var actions = Horizontal();
                actions.FlowDirection = FlowDirection.RightToLeft;
                var cancel = MakeButton("取消");
                cancel.DialogResult = DialogResult.Cancel;
                var save = MakeButton("应用", true);
                decimal dpi = 0;
                save.Click += (sender, args) =>
                {
                    if (!string.IsNullOrWhiteSpace(input.Text) &&
                        !SearchQuery.TryPositiveDecimal(input.Text.Trim(), out dpi))
                    {
                        hint.Text = "DPI 请输入大于 0 的数值，或留空。";
                        input.Focus();
                        return;
                    }
                    dialog.DialogResult = DialogResult.OK;
                };
                actions.Controls.Add(cancel);
                actions.Controls.Add(save);
                layout.Controls.Add(hint, 0, 0);
                layout.Controls.Add(input, 0, 1);
                layout.Controls.Add(actions, 0, 2);
                dialog.AcceptButton = save;
                dialog.CancelButton = cancel;
                dialog.Controls.Add(layout);
                if (dialog.ShowDialog(this) != DialogResult.OK)
                    return;

                fallbackDpi = string.IsNullOrWhiteSpace(input.Text) ? 0 : dpi;
                UpdateSourceMetrics();
                if (root != null)
                    Search();
            }
        }

        private async Task PickSource()
        {
            string path;
            using (var dialog = new OpenFileDialog
            {
                Title = "选取替换图", Filter = "图片 (*.png;*.jpg;*.jpeg;*.bmp)|*.png;*.jpg;*.jpeg;*.bmp",
                RestoreDirectory = true
            })
            {
                if (dialog.ShowDialog(this) != DialogResult.OK)
                    return;
                path = dialog.FileName;
            }
            await LoadSource(path);
        }

        private async Task LoadSource(string path)
        {
            if (busy)
                return;
            busy = true;
            status.Text = "正在读取替换图…";
            RefreshControls();
            try
            {
                var loaded = await Task.Run(() =>
                {
                    var file = Batch.Inspect(path);
                    return Tuple.Create(file, Batch.Preview(file));
                });
                if (preview.Image != null)
                    preview.Image.Dispose();
                source = loaded.Item1;
                preview.Image = loaded.Item2;
                sourceName.Text = Path.GetFileName(source.Path);
                UpdateSourceMetrics();
                if (root != null)
                    Search();
                else
                    status.Text = "替换图已选取。请选择要扫描的文件夹。";
            }
            catch (Exception error)
            {
                ShowError("无法打开替换图", error);
            }
            finally
            {
                busy = false;
                RefreshControls();
            }
        }

        private void UpdateSourceMetrics()
        {
            if (source == null)
                return;
            sourceSize.Text = source.Resolution == null && fallbackDpi <= 0
                ? "缺少 DPI"
                : Batch.SizeLabel(source, fallbackDpi) + " cm";
            sourceRatio.Text = Batch.NormalizedRatioLabel(source);
        }

        private void CheckAll(bool selected)
        {
            SetChecked(pictures.Items.Cast<ListViewItem>(), selected);
        }

        private void ApplyBoxSelection(Rectangle area)
        {
            if (busy || pendingFilter || !overwriteToleranceValid)
                return;
            if (source == null)
            {
                status.Text = "选取替换图后，就可以拖框勾选可覆盖的底图。";
                return;
            }

            var hits = pictures.Items.Cast<ListViewItem>()
                .Where(item => CanReplace((ImageFile)item.Tag) && item.Bounds.IntersectsWith(area))
                .ToList();
            if (hits.Count == 0)
                return;

            SetChecked(hits, hits.Any(item => !item.Checked));
        }

        private void SetChecked(IEnumerable<ListViewItem> items, bool selected)
        {
            updatingList = true;
            pictures.BeginUpdate();
            try
            {
                foreach (ListViewItem item in items)
                    item.Checked = selected && CanReplace((ImageFile)item.Tag);
            }
            finally
            {
                pictures.EndUpdate();
                updatingList = false;
            }
            RefreshControls();
        }

        private ListViewItem ResultAt(Point point)
        {
            if (busy || !pictures.Enabled || !pictures.ClientRectangle.Contains(point))
                return null;
            var item = pictures.HitTest(point).Item;
            return item != null && item.Tag is ImageFile ? item : null;
        }

        private void ShowResultPreview(ListViewItem item)
        {
            if (busy || item == null || item.ListView != pictures || !(item.Tag is ImageFile))
                return;
            var file = (ImageFile)item.Tag;
            using (var dialog = new Form
            {
                Text = "图片预览", StartPosition = FormStartPosition.CenterParent, ClientSize = new Size(790, 555),
                MinimumSize = new Size(530, 350), Font = Font, ShowInTaskbar = false, MinimizeBox = false
            })
            {
                var layout = Table(1);
                layout.Padding = new Padding(12);
                layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 28));
                layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 28));
                layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
                layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 43));
                var path = new TextBox
                {
                    Dock = DockStyle.Fill, ReadOnly = true, AccessibleName = "图片相对路径",
                    Text = Batch.RelativePath(root, file.Path)
                };
                string size = Batch.SizeLabel(file, fallbackDpi);
                if (size != "缺少 DPI")
                    size += file.Resolution == null ? " cm（补填 DPI）" : " cm";
                layout.Controls.Add(path, 0, 0);
                layout.Controls.Add(MakeLabel(size + "  ·  " + file.Width + " × " + file.Height + " px  ·  "
                    + Batch.NormalizedRatioLabel(file) + "  ·  覆盖资格：" + item.SubItems[4].Text, Muted), 0, 1);

                var canvas = new Panel { Dock = DockStyle.Fill, BackColor = Color.FromArgb(238, 241, 244),
                    AccessibleName = "大图预览" };
                layout.Controls.Add(canvas, 0, 2);
                Bitmap previewImage = null;
                bool closed = false;
                string message = "正在加载图片…";
                canvas.Paint += (sender, args) => PaintResultPreview(args.Graphics, canvas.ClientRectangle, previewImage, message);
                canvas.Resize += (sender, args) => canvas.Invalidate();

                var actions = Horizontal();
                actions.Padding = new Padding(0, 7, 0, 0);
                actions.FlowDirection = FlowDirection.RightToLeft;
                var close = MakeButton("关闭", true);
                close.DialogResult = DialogResult.Cancel;
                var locate = MakeButton("打开所在文件夹");
                locate.Click += async (sender, args) => await OpenResultFolder(file, dialog);
                actions.Controls.Add(close);
                actions.Controls.Add(locate);
                layout.Controls.Add(actions, 0, 3);
                dialog.CancelButton = close;
                dialog.Controls.Add(layout);
                dialog.ActiveControl = close;
                dialog.Shown += async (sender, args) =>
                {
                    Bitmap loaded = null;
                    try
                    {
                        loaded = await Task.Run(() => Batch.Preview(file, 1600));
                        if (!closed && !dialog.IsDisposed)
                        {
                            previewImage = loaded;
                            loaded = null;
                        }
                    }
                    catch (Exception error)
                    {
                        message = "无法预览图片。" + error.Message;
                    }
                    finally
                    {
                        if (loaded != null)
                            loaded.Dispose();
                        if (!closed && !canvas.IsDisposed)
                            canvas.Invalidate();
                    }
                };
                try { dialog.ShowDialog(this); }
                finally
                {
                    closed = true;
                    if (previewImage != null)
                        previewImage.Dispose();
                }
            }
        }

        private void PaintResultPreview(Graphics graphics, Rectangle area, Bitmap image, string message)
        {
            area.Inflate(-12, -12);
            if (area.Width <= 0 || area.Height <= 0)
                return;
            if (image == null)
            {
                TextRenderer.DrawText(graphics, message, Font, area, Muted, TextFormatFlags.HorizontalCenter
                    | TextFormatFlags.VerticalCenter | TextFormatFlags.WordBreak);
                return;
            }
            double scale = Math.Min((double)area.Width / image.Width, (double)area.Height / image.Height);
            int width = Math.Max(1, (int)Math.Round(image.Width * scale));
            int height = Math.Max(1, (int)Math.Round(image.Height * scale));
            var placement = new Rectangle(area.Left + (area.Width - width) / 2, area.Top + (area.Height - height) / 2,
                width, height);
            using (var attributes = new ImageAttributes())
            {
                attributes.SetWrapMode(WrapMode.TileFlipXY);
                graphics.DrawImage(image, placement, 0, 0, image.Width, image.Height, GraphicsUnit.Pixel, attributes);
            }
            using (var border = new Pen(Color.FromArgb(150, 164, 176)))
                graphics.DrawRectangle(border, placement.X, placement.Y, width - 1, height - 1);
        }

        [DllImport("shell32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
        private static extern IntPtr ILCreateFromPathW(string path);

        [DllImport("shell32.dll", ExactSpelling = true)]
        private static extern int SHOpenFolderAndSelectItems(IntPtr pidl, uint count, IntPtr items, uint flags);

        [DllImport("shell32.dll", ExactSpelling = true)]
        private static extern void ILFree(IntPtr pidl);

        private async Task OpenResultFolder(ImageFile file, Control owner = null)
        {
            int request = ++folderOpenRequest;
            try
            {
                if (!File.Exists(file.Path))
                    throw new FileNotFoundException("这张图片已不存在或无法访问，请重新扫描。");
                string fullPath = Path.GetFullPath(file.Path);
                if (Application.OleRequired() != ApartmentState.STA)
                    throw new InvalidOperationException("无法初始化 Windows 文件资源管理器，请重启软件后重试。");

                SelectInExplorer(fullPath);
                // Explorer can report success before a new folder view is ready to select the item.
                await Task.Delay(1000);
                if (!IsDisposed && request == folderOpenRequest)
                    SelectInExplorer(fullPath);
            }
            catch (Exception error)
            {
                ShowError("无法打开所在文件夹", error, owner != null && !owner.IsDisposed ? owner : this);
            }
        }

        private static void SelectInExplorer(string fullPath)
        {
            IntPtr pidl = ILCreateFromPathW(fullPath);
            if (pidl == IntPtr.Zero)
                throw new IOException("Windows 文件资源管理器无法识别这张图片的路径，请重新扫描。");
            try
            {
                int result = SHOpenFolderAndSelectItems(pidl, 0, IntPtr.Zero, 0);
                if (result < 0)
                    throw new COMException("Windows 文件资源管理器无法选中这张图片（错误代码 0x"
                        + result.ToString("X8") + "）。", result);
            }
            finally
            {
                ILFree(pidl);
            }
        }

        private async Task ReplaceSelected()
        {
            if (busy || pendingFilter || !overwriteToleranceValid)
                return;
            var targets = pictures.CheckedItems.Cast<ListViewItem>()
                .Select(item => (ImageFile)item.Tag).Where(CanReplace).ToList();
            if (targets.Count == 0)
                return;
            var replacement = source;
            decimal tolerancePercent = overwriteTolerancePercent;
            string backupRoot = backupBeforeReplace.Checked ? root : null;
            int stretchCount = targets.Count(file => !Batch.SameRatio(replacement, file));
            string prompt = "将直接覆盖已选中的 " + targets.Count + " 张图片。";
            prompt += backupRoot == null ? "\n未开启自动备份，覆盖后无法在软件内撤销。"
                : "\n原图将备份到当前文件夹的同级目录。";
            if (stretchCount > 0)
                prompt += "\n其中 " + stretchCount + " 张宽高比不同，替换图会拉伸到各自的宽高。";
            var confirm = MessageBox.Show(this, prompt + "\n\n确定继续吗？",
                "确认覆盖原文件", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2);
            if (confirm != DialogResult.Yes)
                return;

            busy = true;
            status.Text = "正在覆盖图片…";
            var cancellation = new CancellationTokenSource();
            replacementStop = cancellation;
            IProgress<Tuple<int, int, string>> progress = new Progress<Tuple<int, int, string>>(item =>
            {
                if (replacementStop == cancellation && !cancellation.IsCancellationRequested)
                    status.Text = "正在覆盖 " + item.Item1 + " / " + item.Item2 + " 张… " + item.Item3;
            });
            RefreshControls();
            var replacementIssues = new List<string>();
            try
            {
                await thumbnails.DrainAsync();
                var run = await Task.Run(() => Batch.Replace(replacement, targets, replacementIssues, tolerancePercent,
                    backupRoot, (done, total, name) => progress.Report(Tuple.Create(done, total, name)), cancellation.Token));
                if (run.Succeeded > 0)
                    undoBackups = run.Backups;
                replacementStop = null;
                status.Text = "正在重新扫描…";
                RefreshControls();
                await RefreshAfterWrite(replacementIssues);
                status.Text = (run.Processed < targets.Count ? "已停止。 " : "")
                    + "已覆盖 " + run.Succeeded + " 张，失败 " + (run.Processed - run.Succeeded)
                    + " 张，未处理 " + (targets.Count - run.Processed) + " 张。";
            }
            catch (Exception error)
            {
                ShowError("批处理未能完成", error);
            }
            finally
            {
                replacementStop = null;
                cancellation.Dispose();
                busy = false;
                RefreshControls();
            }
        }

        private async Task UndoLastReplacement()
        {
            if (busy || undoBackups.Count == 0 || MessageBox.Show(this,
                "将从备份恢复上次覆盖的 " + undoBackups.Count + " 张图片。确定继续吗？",
                "确认撤销上次覆盖", MessageBoxButtons.YesNo, MessageBoxIcon.Warning,
                MessageBoxDefaultButton.Button2) != DialogResult.Yes)
                return;
            var pending = undoBackups.ToList();
            int total = pending.Count;
            var restoreIssues = new List<string>();
            busy = true;
            status.Text = "正在恢复原图…";
            RefreshControls();
            try
            {
                await thumbnails.DrainAsync();
                int restored = await Task.Run(() => Batch.Restore(pending, restoreIssues));
                undoBackups = pending;
                await RefreshAfterWrite(restoreIssues);
                status.Text = "已恢复 " + restored + " 张，未恢复 " + (total - restored) + " 张。";
            }
            catch (Exception error)
            {
                undoBackups = pending;
                ShowError("恢复未能完成", error);
            }
            finally
            {
                busy = false;
                RefreshControls();
            }
        }

        private async Task RefreshAfterWrite(List<string> writeIssues)
        {
            var scanIssues = new List<string>();
            var previous = images;
            images = await Task.Run(() => Batch.Scan(root, scanIssues, previous));
            folderMissingDpi = images.Any(file => file.Resolution == null);
            issues = writeIssues.Concat(scanIssues).ToList();
            Search();
        }

        private void ShowError(string action, Exception error, IWin32Window owner = null)
        {
            status.Text = action + "。";
            MessageBox.Show(owner ?? this, error.Message, action, MessageBoxButtons.OK, MessageBoxIcon.Error);
        }

        private void ShowIssues()
        {
            using (var details = new Form
            {
                Text = "处理详情", StartPosition = FormStartPosition.CenterParent, Size = new Size(720, 360),
                MinimizeBox = false, Font = Font
            })
            {
                details.Controls.Add(new TextBox
                {
                    Dock = DockStyle.Fill, Multiline = true, ReadOnly = true, WordWrap = false,
                    ScrollBars = ScrollBars.Both, Lines = issues.ToArray()
                });
                details.ShowDialog(this);
            }
        }
    }

    internal static class FolderPicker
    {
        public static string Open(IntPtr owner)
        {
            var classId = new Guid("DC1C5A9C-E88A-4DDE-A5A1-60F82A20AEF7");
            var dialog = (IFileDialog)Activator.CreateInstance(Type.GetTypeFromCLSID(classId, true));
            try
            {
                const uint pickFolders = 0x20;
                const uint forceFileSystem = 0x40;
                const uint noChangeDirectory = 0x8;
                uint options;
                dialog.GetOptions(out options);
                dialog.SetOptions(options | pickFolders | forceFileSystem | noChangeDirectory);
                dialog.SetTitle("选择底图所在的文件夹");
                int result = dialog.Show(owner);
                if (result == unchecked((int)0x800704C7))
                    return null;
                Marshal.ThrowExceptionForHR(result);
                IShellItem item;
                dialog.GetResult(out item);
                try
                {
                    const uint fileSystemPath = 0x80058000;
                    IntPtr path;
                    item.GetDisplayName(fileSystemPath, out path);
                    try { return Marshal.PtrToStringUni(path); }
                    finally { Marshal.FreeCoTaskMem(path); }
                }
                finally { Marshal.ReleaseComObject(item); }
            }
            finally { Marshal.ReleaseComObject(dialog); }
        }

        // The unused methods keep the native COM slots in their declared order.
        [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        [Guid("42F85136-DB7E-439C-85F1-E4075D135FC8")]
        private interface IFileDialog
        {
            [PreserveSig] int Show(IntPtr owner);
            void SetFileTypes();
            void SetFileTypeIndex();
            void GetFileTypeIndex();
            void Advise();
            void Unadvise();
            void SetOptions(uint options);
            void GetOptions(out uint options);
            void SetDefaultFolder();
            void SetFolder();
            void GetFolder();
            void GetCurrentSelection();
            void SetFileName();
            void GetFileName();
            void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string title);
            void SetOkButtonLabel();
            void SetFileNameLabel();
            void GetResult(out IShellItem item);
        }

        [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        [Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE")]
        private interface IShellItem
        {
            void BindToHandler();
            void GetParent();
            void GetDisplayName(uint kind, out IntPtr name);
        }
    }
}
