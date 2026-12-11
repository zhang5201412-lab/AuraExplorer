using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security;
using System.Threading;

namespace WhiteImageReplace
{
    internal sealed class FileStamp
    {
        private readonly long length;
        private readonly DateTime modified;
        private readonly DateTime created;

        public FileStamp(string path) : this(new FileInfo(path))
        {
        }

        public FileStamp(FileInfo info)
        {
            if ((info.Attributes & (FileAttributes.ReparsePoint | FileAttributes.Directory)) != 0)
                throw new IOException("无法处理链接或文件夹。");
            length = info.Length;
            modified = info.LastWriteTimeUtc;
            created = info.CreationTimeUtc;
        }

        public bool IsCurrent(string path)
        {
            return Matches(new FileStamp(path));
        }

        public bool Matches(FileStamp other)
        {
            return length == other.length && modified == other.modified && created == other.created;
        }
    }

    internal sealed class ImageFile
    {
        public readonly string Path;
        public readonly FileStamp Stamp;
        public readonly int Width;
        public readonly int Height;
        public readonly string Extension;
        public readonly PrintResolution Resolution;

        public ImageFile(string path, FileStamp stamp, int width, int height, PrintResolution resolution)
        {
            Path = path;
            Stamp = stamp;
            Width = width;
            Height = height;
            Extension = System.IO.Path.GetExtension(path);
            Resolution = resolution;
        }
    }

    internal sealed class FolderRatioCount
    {
        public readonly string Key;
        public readonly int Count;
        public readonly string Label;
        public readonly int Width;
        public readonly int Height;

        public FolderRatioCount(string key, int count, string label, int width = 0, int height = 0)
        {
            Key = key;
            Count = count;
            Label = label;
            Width = width;
            Height = height;
        }

        public override string ToString()
        {
            return Label;
        }
    }

    internal sealed class ReplacementBackup
    {
        public readonly string OriginalPath;
        public readonly string BackupPath;
        public readonly string Root;
        public readonly string BackupRoot;
        public FileStamp WrittenStamp;
        public FileStamp BackupStamp;

        public ReplacementBackup(string originalPath, string backupPath, string root, string backupRoot)
        {
            OriginalPath = originalPath;
            BackupPath = backupPath;
            Root = root;
            BackupRoot = backupRoot;
        }
    }

    internal sealed class ReplacementRun
    {
        public int Processed;
        public int Succeeded;
        public readonly List<ReplacementBackup> Backups = new List<ReplacementBackup>();
    }

    internal static class Batch
    {
        public const decimal DefaultRatioTolerancePercent = 0.5m;

        public static bool IsFileError(Exception error)
        {
            return error is IOException || error is UnauthorizedAccessException ||
                error is ArgumentException || error is ExternalException ||
                error is NotSupportedException || error is SecurityException ||
                error is OutOfMemoryException || error is OverflowException;
        }

        private static ImageFormat FormatFor(string path)
        {
            switch ((Path.GetExtension(path) ?? "").ToLowerInvariant())
            {
                case ".png": return ImageFormat.Png;
                case ".jpg":
                case ".jpeg": return ImageFormat.Jpeg;
                case ".bmp": return ImageFormat.Bmp;
                default: return null;
            }
        }

        public static bool SupportsImageFile(string path)
        {
            return FormatFor(path) != null;
        }

        private static Image OpenImage(Stream stream, string path, bool validatePixels = true)
        {
            var image = Image.FromStream(stream, validatePixels, validatePixels);
            var format = FormatFor(path);
            if (format != null && image.RawFormat.Guid == format.Guid)
                return image;
            image.Dispose();
            throw new IOException("文件内容与支持的扩展名不符。");
        }

        private static RotateFlipType Orientation(Image image)
        {
            const int orientationId = 0x0112;
            if (Array.IndexOf(image.PropertyIdList, orientationId) < 0)
                return RotateFlipType.RotateNoneFlipNone;
            var value = image.GetPropertyItem(orientationId).Value;
            if (value.Length < 2)
                return RotateFlipType.RotateNoneFlipNone;
            int code = value[0] == 0 ? value[1] : value[0];
            switch (code)
            {
                case 2: return RotateFlipType.RotateNoneFlipX;
                case 3: return RotateFlipType.Rotate180FlipNone;
                case 4: return RotateFlipType.Rotate180FlipX;
                case 5: return RotateFlipType.Rotate90FlipX;
                case 6: return RotateFlipType.Rotate90FlipNone;
                case 7: return RotateFlipType.Rotate270FlipX;
                case 8: return RotateFlipType.Rotate270FlipNone;
                default: return RotateFlipType.RotateNoneFlipNone;
            }
        }

        public static ImageFile Inspect(string path)
        {
            path = Path.GetFullPath(path);
            return Inspect(path, new FileStamp(path), true);
        }

        private static ImageFile Inspect(string path, FileStamp stamp, bool validatePixels)
        {
            using (var stream = File.Open(path, FileMode.Open, FileAccess.Read, FileShare.Read))
            using (var image = OpenImage(stream, path, validatePixels))
            {
                int rotation = (int)Orientation(image) & 3;
                bool swap = rotation % 2 != 0;
                var resolution = PrintResolution.Read(stream, image);
                if (swap && resolution != null)
                    resolution = resolution.SwapAxes();
                if (!stamp.IsCurrent(path))
                    throw new IOException("图片在读取期间发生了变化。");
                return new ImageFile(path, stamp, swap ? image.Height : image.Width,
                    swap ? image.Width : image.Height, resolution);
            }
        }

        public static List<ImageFile> Scan(string folder, List<string> issues, IEnumerable<ImageFile> previous = null)
        {
            var files = new List<ImageFile>();
            var cachedFiles = previous == null ? null : previous.ToDictionary(file => file.Path, StringComparer.Ordinal);
            var directories = new Stack<DirectoryInfo>();
            directories.Push(new DirectoryInfo(folder));
            while (directories.Count > 0)
            {
                var directory = directories.Pop();
                try
                {
                    foreach (var entry in directory.EnumerateFileSystemInfos())
                    {
                        try
                        {
                            if ((entry.Attributes & FileAttributes.ReparsePoint) != 0)
                                continue;
                            var subdirectory = entry as DirectoryInfo;
                            if (subdirectory != null)
                            {
                                directories.Push(subdirectory);
                                continue;
                            }
                            if (!SupportsImageFile(entry.Name))
                                continue;

                            var stamp = new FileStamp((FileInfo)entry);
                            ImageFile cached;
                            if (cachedFiles != null && cachedFiles.TryGetValue(entry.FullName, out cached) &&
                                cached.Stamp.Matches(stamp))
                                files.Add(cached);
                            else
                                files.Add(Inspect(entry.FullName, stamp, false));
                        }
                        catch (Exception error)
                        {
                            if (!IsFileError(error))
                                throw;
                            issues.Add(DisplayError(entry.FullName, error));
                        }
                    }
                }
                catch (Exception error)
                {
                    if (!IsFileError(error))
                        throw;
                    issues.Add(DisplayError(directory.FullName, error));
                }
            }
            files.Sort((first, second) => StringComparer.OrdinalIgnoreCase.Compare(first.Path, second.Path));
            return files;
        }

        public static string DisplayError(string path, Exception error)
        {
            return path + "  |  " + error.Message;
        }

        public static string RelativePath(string root, string path)
        {
            string prefix = root.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar)
                + Path.DirectorySeparatorChar;
            return path.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) ? path.Substring(prefix.Length) : path;
        }

        public static bool SamePath(ImageFile first, ImageFile second)
        {
            return string.Equals(first.Path, second.Path, StringComparison.OrdinalIgnoreCase);
        }

        private static bool SameRatio(int width, int height, int otherWidth, int otherHeight)
        {
            return (long)width * otherHeight == (long)otherWidth * height;
        }

        public static bool SameRatio(ImageFile first, ImageFile second)
        {
            return SameRatio(first.Width, first.Height, second.Width, second.Height);
        }

        public static bool CanReplace(ImageFile source, ImageFile target, decimal tolerancePercent)
        {
            return source != null && target != null && tolerancePercent >= 0 && !SamePath(source, target)
                && MatchesRatio(target, source.Width, source.Height, true, tolerancePercent);
        }

        public static bool Matches(ImageFile file, string root, string keyword, decimal widthCm, decimal heightCm,
            int ratioWidth, int ratioHeight, decimal fallbackDpi = 0, bool approximateRatio = false,
            decimal tolerancePercent = DefaultRatioTolerancePercent)
        {
            return ((widthCm == 0 && heightCm == 0) || MatchesSize(file, widthCm, heightCm, fallbackDpi))
                && MatchesRatio(file, ratioWidth, ratioHeight, approximateRatio, tolerancePercent)
                && SearchQuery.MatchesName(RelativePath(root, file.Path), keyword);
        }

        public static bool MatchesRatio(ImageFile file, int ratioWidth, int ratioHeight, bool approximate,
            decimal tolerancePercent = DefaultRatioTolerancePercent)
        {
            if (ratioWidth == 0 && ratioHeight == 0)
                return true;
            return approximate && tolerancePercent != 0
                ? MatchesReferenceRatio(file, ratioWidth, ratioHeight, tolerancePercent)
                : SameRatio(file.Width, file.Height, ratioWidth, ratioHeight);
        }

        public static bool MatchesReferenceRatio(ImageFile file, decimal referenceWidth, decimal referenceHeight,
            decimal tolerancePercent = DefaultRatioTolerancePercent)
        {
            if (referenceWidth <= 0 || referenceHeight <= 0 || tolerancePercent < 0 ||
                Math.Sign(file.Width - file.Height) != referenceWidth.CompareTo(referenceHeight))
                return false;

            double reference = (double)referenceWidth / (double)referenceHeight;
            if (tolerancePercent == 0)
            {
                // Only divide in decimal when the reference is within the range of pixel ratios.
                return reference >= 1.0 / int.MaxValue && reference <= int.MaxValue
                    && (decimal)file.Width / file.Height == referenceWidth / referenceHeight;
            }
            double actual = (double)file.Width / file.Height;
            return Math.Abs(actual / reference - 1) <= (double)(tolerancePercent / 100m) + 1e-12;
        }

        public static List<List<ImageFile>> GroupByRatio(IEnumerable<ImageFile> files,
            decimal tolerancePercent = DefaultRatioTolerancePercent)
        {
            var groups = new List<List<ImageFile>>();
            List<ImageFile> current = null;
            var ordered = files.OrderBy(file => Math.Sign(file.Width - file.Height))
                .ThenBy(file => (decimal)file.Width / file.Height);
            foreach (var file in ordered)
            {
                // Comparing with the lowest ratio keeps the whole group's range within the tolerance.
                if (current == null || !MatchesRatio(file, current[0].Width, current[0].Height, true, tolerancePercent))
                {
                    current = new List<ImageFile>();
                    groups.Add(current);
                }
                current.Add(file);
            }
            return groups.Where(group => group.Count > 1).OrderByDescending(group => group.Count).ToList();
        }

        private static bool MatchesSize(ImageFile file, decimal widthCm, decimal heightCm, decimal fallbackDpi)
        {
            double dpiX;
            double dpiY;
            string extension = file.Extension.ToLowerInvariant();
            bool roundedDensity = file.Resolution != null && (extension == ".png" || extension == ".bmp");
            return TryGetDpi(file, fallbackDpi, out dpiX, out dpiY)
                && MatchesAxis(file.Width, (double)widthCm, dpiX, roundedDensity)
                && MatchesAxis(file.Height, (double)heightCm, dpiY, roundedDensity);
        }

        private static bool MatchesAxis(int pixels, double cm, double dpi, bool roundedDensity)
        {
            // The raster rounds to a pixel and PNG/BMP round density to a pixel per meter.
            double tolerance = 0.50000001 + (roundedDensity ? cm * 0.005 : 0);
            return Math.Abs(pixels - cm * dpi / 2.54) <= tolerance;
        }

        private static bool TryGetDpi(ImageFile file, decimal fallbackDpi, out double dpiX, out double dpiY)
        {
            dpiX = file.Resolution == null ? (double)fallbackDpi : file.Resolution.DpiX;
            dpiY = file.Resolution == null ? (double)fallbackDpi : file.Resolution.DpiY;
            return dpiX > 0 && dpiY > 0;
        }

        public static string SizeLabel(ImageFile file, decimal fallbackDpi)
        {
            double dpiX;
            double dpiY;
            if (!TryGetDpi(file, fallbackDpi, out dpiX, out dpiY))
                return "缺少 DPI";
            return (file.Width * 2.54 / dpiX).ToString("0.##", CultureInfo.InvariantCulture) + " × "
                + (file.Height * 2.54 / dpiY).ToString("0.##", CultureInfo.InvariantCulture);
        }

        public static string RatioLabel(ImageFile file)
        {
            int first = file.Width;
            int second = file.Height;
            while (second != 0)
            {
                int remainder = first % second;
                first = second;
                second = remainder;
            }
            return (file.Width / first) + "∶" + (file.Height / first);
        }

        public static string NormalizedRatioLabel(ImageFile file)
        {
            return "1.00:" + ((decimal)file.Height / file.Width).ToString("0.00", CultureInfo.InvariantCulture);
        }

        public static List<FolderRatioCount> CountFolderRatios(IEnumerable<ImageFile> files)
        {
            var groups = files.GroupBy(RatioLabel).Select(group =>
            {
                var sample = group.First();
                decimal heightRatio = (decimal)sample.Height / sample.Width;
                return new
                {
                    group.Key,
                    Count = group.Count(),
                    HeightRatio = heightRatio,
                    Display = "1x" + heightRatio.ToString("0.00", CultureInfo.InvariantCulture),
                    sample.Width,
                    sample.Height
                };
            }).OrderByDescending(group => group.Count).ThenBy(group => group.HeightRatio).ToList();

            var collisions = new HashSet<string>(groups.GroupBy(group => group.Display)
                .Where(group => group.Count() > 1).Select(group => group.Key));
            return groups.Select(group => new FolderRatioCount(group.Key, group.Count,
                group.Display + (collisions.Contains(group.Display) ? " (" + group.Key + ")" : "") + " * " + group.Count + " 张",
                group.Width, group.Height)).ToList();
        }

        private static void ReadSource(ImageFile source, Action<Image> useImage)
        {
            using (var stream = File.Open(source.Path, FileMode.Open, FileAccess.Read, FileShare.Read))
            using (var image = OpenImage(stream, source.Path))
            {
                if (!source.Stamp.IsCurrent(source.Path))
                    throw new IOException("替换图发生了变化，请重新选择。");
                var rotation = Orientation(image);
                if (rotation != RotateFlipType.RotateNoneFlipNone)
                    image.RotateFlip(rotation);
                useImage(image);
            }
        }

        private static Bitmap Render(Image source, int width, int height)
        {
            var output = new Bitmap(width, height, PixelFormat.Format24bppRgb);
            try
            {
                using (var canvas = Graphics.FromImage(output))
                using (var attributes = new ImageAttributes())
                {
                    canvas.Clear(Color.White);
                    canvas.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    canvas.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    attributes.SetWrapMode(WrapMode.TileFlipXY);
                    canvas.DrawImage(source, new Rectangle(0, 0, width, height),
                        0, 0, source.Width, source.Height, GraphicsUnit.Pixel, attributes);
                }
                return output;
            }
            catch
            {
                output.Dispose();
                throw;
            }
        }

        public static Bitmap Preview(ImageFile source, int maxSide = 360)
        {
            Bitmap preview = null;
            ReadSource(source, image =>
            {
                double scale = Math.Min(1.0, (double)maxSide / Math.Max(image.Width, image.Height));
                preview = Render(image, Math.Max(1, (int)Math.Round(image.Width * scale)),
                    Math.Max(1, (int)Math.Round(image.Height * scale)));
            });
            return preview;
        }

        public static ReplacementRun Replace(ImageFile source, IList<ImageFile> targets, List<string> issues,
            decimal tolerancePercent = 0, string backupRoot = null, Action<int, int, string> progress = null,
            CancellationToken cancellationToken = default(CancellationToken))
        {
            if (source == null)
                throw new ArgumentNullException("source");
            if (tolerancePercent < 0)
                throw new ArgumentOutOfRangeException("tolerancePercent");

            var run = new ReplacementRun();
            if (cancellationToken.IsCancellationRequested || targets.Count == 0)
                return run;
            string backupFolder = null;
            if (backupRoot != null)
            {
                var root = new DirectoryInfo(backupRoot);
                if (root.Parent == null)
                    throw new IOException("磁盘根目录没有同级位置可创建备份，请选择其下的文件夹。");
                backupRoot = root.FullName;
                backupFolder = Path.Combine(root.Parent.FullName, root.Name + "_净图备份_"
                    + DateTime.Now.ToString("yyyyMMdd_HHmmss", CultureInfo.InvariantCulture)
                    + "_" + Guid.NewGuid().ToString("N").Substring(0, 8));
            }

            ReadSource(source, image =>
            {
                foreach (var target in targets)
                {
                    if (cancellationToken.IsCancellationRequested)
                        break;
                    string name = Path.GetFileName(target.Path);
                    if (progress != null)
                        progress(run.Processed, targets.Count, name);
                    try
                    {
                        if (!CanReplace(source, target, tolerancePercent))
                            throw new IOException(SamePath(source, target) ? "替换图本身不能作为底图。"
                                : "图片方向不同，或宽高比超出设定的覆盖误差。");
                        ReplacementBackup backup = null;
                        if (backupFolder != null)
                        {
                            string relative = CheckedRelativePath(backupRoot, target.Path);
                            backup = new ReplacementBackup(target.Path, Path.Combine(backupFolder, relative),
                                backupRoot, backupFolder);
                        }
                        ReplaceOne(image, target, backup);
                        run.Succeeded++;
                        if (backup != null)
                        {
                            run.Backups.Add(backup);
                            backup.WrittenStamp = new FileStamp(target.Path);
                        }
                    }
                    catch (Exception error)
                    {
                        if (!IsFileError(error))
                            throw;
                        issues.Add(DisplayError(target.Path, error));
                    }
                    run.Processed++;
                    if (progress != null)
                        progress(run.Processed, targets.Count, name);
                }
            });
            return run;
        }

        private static string CheckedRelativePath(string root, string path)
        {
            string prefix = Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar)
                + Path.DirectorySeparatorChar;
            string fullPath = Path.GetFullPath(path);
            if (!fullPath.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
                throw new IOException("文件不在指定文件夹中。");
            for (var directory = new DirectoryInfo(Path.GetDirectoryName(fullPath)); directory != null; directory = directory.Parent)
            {
                if ((directory.Attributes & FileAttributes.ReparsePoint) != 0)
                    throw new IOException("无法通过链接目录备份或恢复图片。");
                if (string.Equals(directory.FullName.TrimEnd(Path.DirectorySeparatorChar),
                    prefix.TrimEnd(Path.DirectorySeparatorChar), StringComparison.OrdinalIgnoreCase))
                    break;
            }
            return fullPath.Substring(prefix.Length);
        }

        private static void CheckWritable(string path)
        {
            if ((File.GetAttributes(path) & FileAttributes.ReadOnly) != 0)
                throw new IOException("文件为只读，无法覆盖。");
        }

        public static int Restore(List<ReplacementBackup> backups, List<string> issues)
        {
            int restored = 0;
            foreach (var backup in backups.ToArray())
            {
                try
                {
                    CheckedRelativePath(backup.Root, backup.OriginalPath);
                    CheckedRelativePath(backup.BackupRoot, backup.BackupPath);
                    if (backup.WrittenStamp == null || !backup.WrittenStamp.IsCurrent(backup.OriginalPath))
                        throw new IOException("图片在覆盖后发生了变化，已跳过恢复。");
                    if (!backup.BackupStamp.IsCurrent(backup.BackupPath))
                        throw new IOException("备份文件发生了变化，已跳过恢复。");
                    CheckWritable(backup.OriginalPath);
                    string tempPath = Path.Combine(Path.GetDirectoryName(backup.OriginalPath),
                        ".image-restore-" + Guid.NewGuid().ToString("N") + ".tmp");
                    try
                    {
                        CopyChecked(backup.BackupPath, tempPath, backup.BackupStamp);
                        if (!backup.WrittenStamp.IsCurrent(backup.OriginalPath))
                            throw new IOException("图片在恢复前发生了变化，已跳过恢复。");
                        CheckWritable(backup.OriginalPath);
                        File.Replace(tempPath, backup.OriginalPath, null, true);
                    }
                    finally
                    {
                        if (File.Exists(tempPath))
                            File.Delete(tempPath);
                    }
                    backups.Remove(backup);
                    restored++;
                }
                catch (Exception error)
                {
                    if (!IsFileError(error))
                        throw;
                    issues.Add(DisplayError(backup.OriginalPath, error));
                }
            }
            return restored;
        }

        private static void CopyChecked(string source, string destination, FileStamp expected)
        {
            using (var input = File.Open(source, FileMode.Open, FileAccess.Read, FileShare.Read))
            {
                if (!expected.IsCurrent(source))
                    throw new IOException("图片在复制前发生了变化。");
                using (var output = new FileStream(destination, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                {
                    input.CopyTo(output);
                    output.Flush(true);
                }
            }
        }

        private static void ReplaceOne(Image source, ImageFile target, ReplacementBackup backup)
        {
            if (!target.Stamp.IsCurrent(target.Path))
                throw new IOException("图片在扫描后发生了变化，请重新扫描。");
            CheckWritable(target.Path);

            // Scanning reads metadata first. Validate the pixels before replacing a selected file.
            using (var original = File.Open(target.Path, FileMode.Open, FileAccess.Read, FileShare.Read))
            using (OpenImage(original, target.Path))
            {
            }

            string directory = Path.GetDirectoryName(target.Path);
            string tempPath = Path.Combine(directory, ".image-replace-" + Guid.NewGuid().ToString("N") + ".tmp");
            bool tempCreated = false;
            try
            {
                var format = FormatFor(target.Path);
                using (var output = Render(source, target.Width, target.Height))
                using (var stream = new FileStream(tempPath, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                {
                    tempCreated = true;
                    if (format.Guid == ImageFormat.Jpeg.Guid)
                    {
                        var codec = Array.Find(ImageCodecInfo.GetImageEncoders(), encoder => encoder.FormatID == format.Guid);
                        using (var options = new EncoderParameters(1))
                        {
                            options.Param[0] = new EncoderParameter(Encoder.Quality, 95L);
                            output.Save(stream, codec, options);
                        }
                    }
                    else
                        output.Save(stream, format);
                    stream.Flush(true);
                }

                PrintResolution.Write(tempPath, format, target.Resolution);
                if (backup != null)
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(backup.BackupPath));
                    CheckedRelativePath(backup.BackupRoot, backup.BackupPath);
                    string staging = backup.BackupPath + "." + Guid.NewGuid().ToString("N") + ".tmp";
                    try
                    {
                        CopyChecked(target.Path, staging, target.Stamp);
                        File.Move(staging, backup.BackupPath);
                        backup.BackupStamp = new FileStamp(backup.BackupPath);
                    }
                    finally
                    {
                        if (File.Exists(staging))
                            File.Delete(staging);
                    }
                }
                if (!target.Stamp.IsCurrent(target.Path))
                    throw new IOException("图片在写入前发生了变化，请重新扫描。");
                CheckWritable(target.Path);
                File.Replace(tempPath, target.Path, null, true);
                tempCreated = false;
            }
            finally
            {
                if (tempCreated)
                    File.Delete(tempPath);
            }
        }
    }
}
