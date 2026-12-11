using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace WhiteImageReplace
{
    internal static class Verify
    {
        // Complete pHYs chunks with verified CRCs. Densities are 1,000 and 3,780 pixels per meter.
        private static readonly byte[] PngDensity254Dpi = { 0, 0, 0, 9, 112, 72, 89, 115, 0, 0, 3, 232, 0, 0, 3, 232, 1, 181, 123, 82, 107 };
        private static readonly byte[] PngDensityRounded96Dpi = { 0, 0, 0, 9, 112, 72, 89, 115, 0, 0, 14, 196, 0, 0, 14, 196, 1, 149, 43, 14, 27 };

        [DllImport("user32.dll")]
        private static extern IntPtr SendMessage(IntPtr window, int message, IntPtr wParam, IntPtr lParam);

        [STAThread]
        private static int Main(string[] args)
        {
            if (args.Length != 1)
            {
                Console.Error.WriteLine("Usage: Verify.exe <directory for synthetic fixtures>");
                return 2;
            }

            string fixture = Path.GetFullPath(Path.Combine(args[0], "verify-" + Guid.NewGuid().ToString("N")));
            try
            {
                Run(fixture);
                VerifyRescan(Path.Combine(fixture, "rescan"));
                VerifyFragmentedSearch(Path.Combine(fixture, "search"));
                VerifyApproximateRatio(Path.Combine(fixture, "ratio"));
                VerifyFolderRatioCounts(Path.Combine(fixture, "folder-ratios"));
                VerifyFolderRatioSearch(Path.Combine(fixture, "folder-ratio-search"));
                VerifySearchSyntax();
                VerifyBackups(Path.Combine(fixture, "backups"));
                VerifyViews(Path.Combine(fixture, "views"));
                Console.WriteLine("Passed: scan, search and ratio handling, in-place writes, read-only and overflow isolation, backup and undo, cancellation, WinForms state, thumbnails, and result preview.");
                return 0;
            }
            catch (Exception error)
            {
                Console.Error.WriteLine(error);
                Console.Error.WriteLine("Fixtures: " + fixture);
                return 1;
            }
        }

        private static void Run(string fixture)
        {
            string root = Path.Combine(fixture, "images");
            string cover = Path.Combine(root, "cover.png");
            string nested = Path.Combine(root, "campaign", "cover-set", "small.jpg");
            string bitmapTarget = Path.Combine(root, "plain.bmp");
            string portrait = Path.Combine(root, "cover-portrait.png");
            string wider = Path.Combine(root, "cover-different-ratio.png");
            string stale = Path.Combine(root, "changed.png");
            string corrupt = Path.Combine(root, "damaged.png");
            string source = Path.Combine(fixture, "source.png");
            string printCover = Path.Combine(root, "卡柜挡板.png");
            string roundedCover = Path.Combine(root, "卡柜挡板-96dpi.png");
            string printSource = Path.Combine(fixture, "print-source.png");

            Write(cover, 128, 72, Color.White);
            Write(nested, 64, 36, Color.White);
            Write(bitmapTarget, 32, 18, Color.White);
            Write(portrait, 72, 128, Color.White);
            Write(wider, 80, 60, Color.White);
            Write(stale, 64, 36, Color.White);
            Write(source, 160, 90, Color.SeaGreen);
            Write(printCover, 1150, 500, Color.White);
            Write(roundedCover, 4346, 1890, Color.White);
            Write(printSource, 230, 100, Color.SeaGreen);
            SetTestPngDensity(cover, PngDensity254Dpi);
            SetTestPngDensity(printCover, PngDensity254Dpi);
            SetTestPngDensity(roundedCover, PngDensityRounded96Dpi);
            PrintResolution.Write(nested, ImageFormat.Jpeg, new PrintResolution(150, 300));
            PrintResolution.Write(bitmapTarget, ImageFormat.Bmp, null);
            File.WriteAllText(Path.Combine(root, "readme.txt"), "Ignore this text file.");
            File.WriteAllText(corrupt, "This is not a PNG.");

            var issues = new List<string>();
            List<ImageFile> scanned = Batch.Scan(root, issues);
            Require(scanned.Count == 8, "Scan did not find exactly eight supported files recursively.");
            Require(issues.Any(issue => issue.Contains(Path.GetFileName(corrupt))), "Scan did not identify the damaged PNG.");
            issues.Clear();
            ImageFile first = scanned.Single(file => file.Path == cover);
            ImageFile second = scanned.Single(file => file.Path == nested);
            ImageFile third = scanned.Single(file => file.Path == bitmapTarget);
            ImageFile portraitFile = scanned.Single(file => file.Path == portrait);
            ImageFile otherRatio = scanned.Single(file => file.Path == wider);
            ImageFile changed = scanned.Single(file => file.Path == stale);
            ImageFile printTarget = scanned.Single(file => file.Path == printCover);
            ImageFile roundedTarget = scanned.Single(file => file.Path == roundedCover);
            ImageFile replacement = Batch.Inspect(source);

            Require(Batch.Matches(first, root, "COVER", 0, 0, 0, 0), "Case-insensitive filename search failed.");
            Require(Batch.Matches(second, root, "cover-set", 0, 0, 0, 0), "Parent folder search failed.");
            Require(Batch.Matches(first, root, "cover", 12.8m, 7.2m, 32, 18), "Matching size and reducible ratio failed.");
            Require(!Batch.Matches(second, root, "cover", 12.8m, 7.2m, 16, 9), "Size filter admitted a different print size.");
            Require(!Batch.Matches(first, root, "missing", 12.8m, 7.2m, 16, 9), "Text search was ignored when using size and ratio.");
            Require(!Batch.Matches(first, root, "", 12.8m, 7.2m, 4, 3), "Ratio filter was ignored when using exact size.");
            Require(Batch.SameRatio(replacement, first) && Batch.SameRatio(replacement, second), "Equal ratios with different sizes were rejected.");
            Require(!Batch.SameRatio(replacement, portraitFile) && !Batch.SameRatio(replacement, otherRatio), "An incompatible aspect ratio was admitted.");

            string term;
            decimal width, height;
            Require(SearchQuery.TryParse("卡柜挡板，115x50", out term, out width, out height) &&
                term == "卡柜挡板" && width == 115m && height == 50m, "Chinese comma search failed.");
            Require(Batch.Matches(printTarget, root, term, width, height, 23, 10), "115 x 50 cm image did not match the combined query.");
            Require(Batch.Matches(roundedTarget, root, term, width, height, 0, 0),
                "A 96 DPI PNG was rejected after pHYs rounded pixels per meter.");
            Require(!Batch.Matches(printTarget, root, term, height, width, 0, 0), "The centimeter filter accepted reversed axes.");
            Require(Batch.Matches(printTarget, root, term, 115.03m, 50m, 0, 0), "Pixel rounding broke exact physical-size search.");
            Require(!Batch.Matches(printTarget, root, term, 115.12m, 50m, 0, 0), "A print size outside the rounding tolerance was admitted.");
            Require(SearchQuery.TryParse("卡柜挡板, 115.2 × 50.5 cm", out term, out width, out height) &&
                term == "卡柜挡板" && width == 115.2m && height == 50.5m, "ASCII comma or decimal centimeters failed.");
            Require(SearchQuery.TryParse("115x50", out term, out width, out height) &&
                term == "" && width == 115m && height == 50m, "Size-only search failed.");
            Require(SearchQuery.TryParse("卡柜挡板", out term, out width, out height) &&
                term == "卡柜挡板" && width == 0 && height == 0, "Name-only search failed.");
            Require(!SearchQuery.TryParse("卡柜挡板，115x", out term, out width, out height),
                "An incomplete centimeter suffix was accepted.");
            Require(SearchQuery.TryParse("挡板，宣传", out term, out width, out height) &&
                term == "挡板，宣传" && width == 0 && height == 0, "A comma within an ordinary name was lost.");
            Require(third.Resolution == null, "A BMP without stored physical density reported a default DPI.");
            Require(!Batch.Matches(third, root, "", 3.2m, 1.8m, 0, 0), "Unknown DPI silently matched a centimeter query.");
            Require(Batch.Matches(third, root, "", 3.2m, 1.8m, 0, 0, 25.4m), "Manual fallback DPI did not match.");
            Require(Batch.Matches(printTarget, root, "", 115m, 50m, 0, 0, 300m), "Fallback DPI overrode embedded DPI.");

            byte[] sourceBytes = File.ReadAllBytes(source);
            Write(stale, 64, 36, Color.Crimson);
            File.SetLastWriteTimeUtc(stale, DateTime.UtcNow.AddMinutes(-10));
            byte[] portraitBytes = File.ReadAllBytes(portrait);
            byte[] otherRatioBytes = File.ReadAllBytes(wider);
            byte[] changedBytes = File.ReadAllBytes(stale);
            Batch.Replace(replacement, new[] { portraitFile, otherRatio, changed, first, second, third, replacement }, issues);
            Require(!issues.Any(issue => issue.Contains(cover) || issue.Contains(nested) || issue.Contains(bitmapTarget)),
                "Valid target write failed: " + string.Join(" | ", issues));
            CheckImage(cover, 128, 72, Color.SeaGreen, ImageFormat.Png, 0);
            CheckImage(nested, 64, 36, Color.SeaGreen, ImageFormat.Jpeg, 4);
            CheckImage(bitmapTarget, 32, 18, Color.SeaGreen, ImageFormat.Bmp, 0);
            Require(Batch.Inspect(bitmapTarget).Resolution == null, "Replacement invented stored DPI for a density-less BMP.");
            CheckDpi(nested, 150, 300);
            CheckDpi(cover, 25.4, 25.4);
            Require(issues.Any(issue => issue.Contains(Path.GetFileName(stale))), "Replacement did not report the changed target.");
            Require(sourceBytes.SequenceEqual(File.ReadAllBytes(source)), "Source image changed.");
            Require(portraitBytes.SequenceEqual(File.ReadAllBytes(portrait)), "Portrait target changed despite mismatch.");
            Require(otherRatioBytes.SequenceEqual(File.ReadAllBytes(wider)), "Target changed despite a different ratio.");
            Require(changedBytes.SequenceEqual(File.ReadAllBytes(stale)), "Target changed since scanning was overwritten.");

            issues.Clear();
            Batch.Replace(Batch.Inspect(printSource), new[] { printTarget }, issues);
            Require(issues.Count == 0, "Print target write failed: " + string.Join(" | ", issues));
            CheckImage(printCover, 1150, 500, Color.SeaGreen, ImageFormat.Png, 0);
            Require(Batch.Matches(Batch.Inspect(printCover), root, "卡柜挡板", 115m, 50m, 23, 10),
                "Replaced print target no longer matched its original size.");
        }

        private static void VerifyRescan(string root)
        {
            string rotated = Path.Combine(root, "nested", "rotated.jpg");
            string changed = Path.Combine(root, "changed.bmp");
            string removed = Path.Combine(root, "removed.png");
            string added = Path.Combine(root, "nested", "added.png");
            string mismatch = Path.Combine(root, "renamed.jpg");
            Write(rotated, 24, 16, Color.White);
            PrintResolution.Write(rotated, ImageFormat.Jpeg, new PrintResolution(150, 300));
            // JPEG APP1 with one little-endian TIFF Orientation entry, value 6 (90 degrees clockwise).
            byte[] orientation = { 255, 225, 0, 34, 69, 120, 105, 102, 0, 0, 73, 73, 42, 0, 8, 0, 0, 0,
                1, 0, 18, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0 };
            byte[] jpeg = File.ReadAllBytes(rotated);
            using (var stream = File.Create(rotated))
            {
                stream.Write(jpeg, 0, 2);
                stream.Write(orientation, 0, orientation.Length);
                stream.Write(jpeg, 2, jpeg.Length - 2);
            }
            Write(changed, 32, 18, Color.White);
            Write(removed, 64, 36, Color.White);
            File.Copy(removed, mismatch);

            var issues = new List<string>();
            var first = Batch.Scan(root, issues);
            Require(first.Count == 3 && issues.Count == 1 && issues[0].Contains(mismatch),
                "Initial scan accepted an image with the wrong extension.");
            var oriented = first.Single(file => file.Path == rotated);
            var before = first.Single(file => file.Path == changed);
            Require(oriented.Width == 16 && oriented.Height == 24 &&
                oriented.Resolution != null && oriented.Resolution.DpiX == 300 && oriented.Resolution.DpiY == 150,
                "Scan did not use the rotated JPEG dimensions and DPI axes.");

            Write(changed, 48, 27, Color.SeaGreen);
            File.SetLastWriteTimeUtc(changed, DateTime.UtcNow.AddMinutes(-5));
            File.Delete(removed);
            Write(added, 12, 10, Color.White);
            issues.Clear();
            var second = Batch.Scan(root, issues, first);
            Require(second.Count == 3 && issues.Count == 1 && issues[0].Contains(mismatch),
                "Rescan lost or accepted an unexpected image.");
            Require(ReferenceEquals(oriented, second.Single(file => file.Path == rotated)),
                "Rescan did not reuse unchanged image metadata.");
            var after = second.Single(file => file.Path == changed);
            Require(!ReferenceEquals(before, after) && after.Width == 48 && after.Height == 27,
                "Rescan returned stale dimensions for a changed image.");
            Require(!second.Any(file => file.Path == removed) && second.Any(file => file.Path == added),
                "Rescan retained a deleted image or missed a new one.");
        }

        private static void VerifyFragmentedSearch(string root)
        {
            var samples = new[]
            {
                new { Path = "终端底铺115x50cm.jpg", Width = 1150, Height = 500, Exact = true, Similar = true, Reversed = false },
                new { Path = "终端华为柜底铺115x50cm.jpg", Width = 1150, Height = 500, Exact = true, Similar = true, Reversed = false },
                new { Path = "终端荣耀柜底铺115x50cm.jpg", Width = 1150, Height = 500, Exact = true, Similar = true, Reversed = false },
                new { Path = "卡柜底铺115x50cm.jpg", Width = 1150, Height = 500, Exact = false, Similar = false, Reversed = false },
                new { Path = "底铺华为柜终端115x50cm.jpg", Width = 1150, Height = 500, Exact = true, Similar = true, Reversed = true },
                new { Path = "终端荣耀柜底铺230x100cm.jpg", Width = 2300, Height = 1000, Exact = false, Similar = true, Reversed = false },
                new { Path = "终端荣耀柜底铺115.5x50cm.jpg", Width = 1155, Height = 500, Exact = false, Similar = true, Reversed = false },
                new { Path = "终端荣耀柜底铺116x50cm.jpg", Width = 1160, Height = 500, Exact = false, Similar = false, Reversed = false },
                new { Path = "终端荣耀柜底铺50x115cm.jpg", Width = 500, Height = 1150, Exact = false, Similar = false, Reversed = false },
                new { Path = Path.Combine("终端", "底铺115x50cm.jpg"), Width = 1150, Height = 500, Exact = false, Similar = false, Reversed = false }
            };

            foreach (var sample in samples)
            {
                string path = Path.Combine(root, sample.Path);
                Write(path, sample.Width, sample.Height, Color.White);
                PrintResolution.Write(path, ImageFormat.Jpeg, new PrintResolution(25.4, 25.4));
            }
            var issues = new List<string>();
            var scanned = Batch.Scan(root, issues);
            Require(scanned.Count == samples.Length && issues.Count == 0, "Could not scan the fragmented name fixtures.");

            var queries = new[]
            {
                new { Text = "终端底铺 115x50", Term = "终端底铺" },
                new { Text = "终端 底铺 115x50", Term = "终端 底铺" },
                new { Text = "终端　 底铺　115x50", Term = "终端　 底铺" },
                new { Text = "终端 底铺，115x50", Term = "终端 底铺" }
            };
            foreach (var query in queries)
            {
                string term;
                decimal width, height;
                Require(SearchQuery.TryParse(query.Text, out term, out width, out height) &&
                    term == query.Term && width == 115m && height == 50m,
                    "Could not split the name from the dimensions: " + query.Text);
                foreach (var sample in samples)
                {
                    string path = Path.Combine(root, sample.Path);
                    var file = scanned.Single(image => image.Path == path);
                    bool orderMatches = !sample.Reversed || term.Any(char.IsWhiteSpace);
                    Require(Batch.Matches(file, root, term, width, height, 0, 0) == (sample.Exact && orderMatches),
                        "Unexpected exact centimeter result for " + query.Text + ": " + sample.Path);
                    bool similar = Batch.Matches(file, root, term, 0, 0, 0, 0) &&
                        Batch.MatchesReferenceRatio(file, width, height);
                    Require(similar == (sample.Similar && orderMatches),
                        "Unexpected reference ratio result for " + query.Text + ": " + sample.Path);
                }
            }
        }

        private static void VerifyApproximateRatio(string root)
        {
            string source = Path.Combine(root, "118x24.png");
            string similar = Path.Combine(root, "113x23.png");
            string differentPath = Path.Combine(root, "different.png");
            string verticalPath = Path.Combine(root, "vertical.png");
            Write(source, 1180, 240, Color.SeaGreen);
            Write(similar, 1130, 230, Color.White);
            Write(differentPath, 1186, 240, Color.White);
            Write(verticalPath, 230, 1130, Color.White);
            PrintResolution.Write(similar, ImageFormat.Png, new PrintResolution(150, 300));
            var exact = Batch.Inspect(source);
            var near = Batch.Inspect(similar);
            var different = Batch.Inspect(differentPath);
            var vertical = Batch.Inspect(verticalPath);
            var boundary = new ImageFile(Path.Combine(root, "boundary.png"), null, 201, 100, null);
            var wider = new ImageFile(Path.Combine(root, "wider.png"), null, 403, 200, null);
            var almostSquare = new ImageFile(Path.Combine(root, "almost-square.png"), null, 201, 200, null);

            Require(Batch.Matches(exact, root, "", 0, 0, 118, 24), "Exact ratio did not match its reference.");
            Require(!Batch.Matches(near, root, "", 0, 0, 118, 24), "Exact ratio admitted 113:23 as 118:24.");
            Require(Batch.Matches(exact, root, "", 0, 0, 118, 24, approximateRatio: true) &&
                Batch.Matches(near, root, "", 0, 0, 118, 24, approximateRatio: true),
                "Approximate ratio did not select both 118:24 and 113:23.");
            Require(!Batch.Matches(different, root, "", 0, 0, 118, 24, approximateRatio: true) &&
                !Batch.Matches(vertical, root, "", 0, 0, 118, 24, approximateRatio: true),
                "Approximate ratio admitted a different ratio or rotated image.");
            Require(Batch.Matches(boundary, root, "", 0, 0, 2, 1, approximateRatio: true),
                "Approximate ratio excluded the 0.5 percent boundary.");
            Require(Batch.MatchesReferenceRatio(boundary, 2.5m, 1.25m),
                "Decimal reference ratio excluded the 0.5 percent boundary.");
            Require(!Batch.Matches(almostSquare, root, "", 0, 0, 1, 1, approximateRatio: true),
                "Approximate ratio admitted a landscape image for a square reference.");
            Require(!Batch.MatchesReferenceRatio(near, 118, 24, 0) &&
                !Batch.MatchesReferenceRatio(near, 118, 24, 0.07m) &&
                Batch.MatchesReferenceRatio(near, 118, 24, 0.1m),
                "Reference ratio did not honor the custom tolerance between 0.07 and 0.1 percent.");
            Require(!Batch.MatchesRatio(wider, 2, 1, true, 0.5m) &&
                Batch.MatchesRatio(wider, 2, 1, true, 1m) &&
                !Batch.MatchesRatio(wider, 2, 1, false, 1m),
                "Custom tolerance or the manual exact ratio switch did not handle a 0.75 percent difference.");

            var exactScaled = new ImageFile(Path.Combine(root, "scaled.png"), null, 590, 120, null);
            var chainFirst = new ImageFile(Path.Combine(root, "chain-first.png"), null, 1010, 1000, null);
            var chainSecond = new ImageFile(Path.Combine(root, "chain-second.png"), null, 1014, 1000, null);
            var chainThird = new ImageFile(Path.Combine(root, "chain-third.png"), null, 1018, 1000, null);
            var groups = Batch.GroupByRatio(new[] { exact, chainThird, exactScaled, vertical, chainSecond, near, chainFirst });
            Require(groups.Count == 2 && groups[0].Count == 3 && groups[0][0] == near &&
                groups[0].Contains(exact) && groups[0].Contains(exactScaled),
                "Ratio grouping did not put the largest group first with 113:23 as its anchor.");
            Require(groups[1].SequenceEqual(new[] { chainFirst, chainSecond }),
                "Ratio grouping collected a chain whose extremes were outside tolerance.");
            var square = new ImageFile(Path.Combine(root, "square.png"), null, 200, 200, null);
            Require(Batch.GroupByRatio(new[] { almostSquare, square }).Count == 0,
                "Ratio grouping combined a square and a landscape image.");
            Require(Batch.GroupByRatio(new[] { exact, near, exactScaled }, 0).Single().Count == 2 &&
                Batch.GroupByRatio(new[] { exact, near }, 0.07m).Count == 0 &&
                Batch.GroupByRatio(new[] { exact, near }, 0.1m).Single().Count == 2,
                "Ratio grouping did not honor zero and custom tolerances.");
            Require(Batch.GroupByRatio(new[] { almostSquare, square }, 1m).Count == 0 &&
                !Batch.Matches(vertical, root, "", 0, 0, 118, 24, approximateRatio: true, tolerancePercent: 100m),
                "Custom tolerances weakened orientation checks.");

            Require(!Batch.SameRatio(exact, near), "Approximate search weakened the exact ratio check.");
            Require(!Batch.CanReplace(exact, near, 0) && !Batch.CanReplace(exact, near, 0.07m) &&
                Batch.CanReplace(exact, near, 0.1m), "Replacement eligibility did not honor the selected tolerance.");
            Require(!Batch.CanReplace(exact, exactScaled, -1m) && !Batch.CanReplace(exact, vertical, 100m) &&
                !Batch.CanReplace(exact, exact, 0.1m), "Replacement eligibility admitted a bad tolerance, direction, or source path.");

            byte[] before = File.ReadAllBytes(similar);
            byte[] sourceBefore = File.ReadAllBytes(source);
            byte[] differentBefore = File.ReadAllBytes(differentPath);
            byte[] verticalBefore = File.ReadAllBytes(verticalPath);
            var issues = new List<string>();
            Batch.Replace(exact, new[] { near }, issues);
            Require(issues.Count == 1 && before.SequenceEqual(File.ReadAllBytes(similar)),
                "Replacement accepted an approximately matching target by default.");

            bool rejectedNegativeTolerance = false;
            try
            {
                Batch.Replace(exact, new[] { near }, issues, -1m);
            }
            catch (ArgumentOutOfRangeException error)
            {
                rejectedNegativeTolerance = error.ParamName == "tolerancePercent";
            }
            Require(rejectedNegativeTolerance && before.SequenceEqual(File.ReadAllBytes(similar)),
                "Replacement did not reject a negative tolerance.");

            issues.Clear();
            Batch.Replace(exact, new[] { near, different, vertical, exact }, issues, 0.1m);
            Require(issues.Count == 3 && issues.Any(issue => issue.Contains(differentPath)) &&
                issues.Any(issue => issue.Contains(verticalPath)) && issues.Any(issue => issue.Contains(source)),
                "Tolerant replacement did not report all three ineligible targets.");
            CheckImage(similar, 1130, 230, Color.SeaGreen, ImageFormat.Png, 0);
            CheckDpi(similar, 150, 300);
            Require(sourceBefore.SequenceEqual(File.ReadAllBytes(source)) &&
                differentBefore.SequenceEqual(File.ReadAllBytes(differentPath)) &&
                verticalBefore.SequenceEqual(File.ReadAllBytes(verticalPath)), "Tolerant replacement changed a protected file.");
        }

        private static void VerifyFolderRatioCounts(string root)
        {
            Write(Path.Combine(root, "wide.png"), 120, 60, Color.White);
            Write(Path.Combine(root, "nested", "scaled.jpg"), 200, 100, Color.White);
            Write(Path.Combine(root, "nested", "deeper", "near.png"), 201, 100, Color.White);
            Write(Path.Combine(root, "portrait.png"), 60, 120, Color.White);
            File.WriteAllText(Path.Combine(root, "notes.txt"), "Not an image.");

            var issues = new List<string>();
            var counts = Batch.CountFolderRatios(Batch.Scan(root, issues));
            Require(issues.Count == 0 && counts.Count == 3 && counts.Sum(group => group.Count) == 4,
                "Folder ratio counts did not include all images and singleton groups.");
            Require(counts[0].Key == "2∶1" && counts[0].Count == 2 &&
                counts[0].Label == "1x0.50 (2∶1) * 2 张" && counts[0].ToString() == counts[0].Label,
                "Exact scaled ratios were not merged across directories.");
            Require(counts[1].Key == "201∶100" && counts[1].Count == 1 &&
                counts[1].Label == "1x0.50 (201∶100) * 1 张",
                "Different exact ratios rounded to the same label were not kept distinct.");
            Require(counts[2].Key == "1∶2" && counts[2].Label == "1x2.00 * 1 张" &&
                Batch.CountFolderRatios(Enumerable.Empty<ImageFile>()).Count == 0,
                "Portrait ratio or empty folder count was incorrect.");
        }

        private static void VerifyFolderRatioSearch(string root)
        {
            var reference = new ImageFile(Path.Combine(root, "底铺.png"), null, 3871, 1683, null);
            var exact = new ImageFile(Path.Combine(root, "终端挡板-精确.png"), null, 7742, 3366, null);
            var close = new ImageFile(Path.Combine(root, "终端挡板-接近.png"), null, 2310, 1000, null);
            var distant = new ImageFile(Path.Combine(root, "终端挡板-过宽.png"), null, 2330, 1000, null);
            var portrait = new ImageFile(Path.Combine(root, "终端挡板-竖版.png"), null, 1000, 2310, null);
            var files = new[] { reference, exact, close, distant, portrait };
            var all = new FolderRatioCount(null, files.Length, "全部比例");
            var groups = Batch.CountFolderRatios(files);
            var selected = groups.Single(group => group.Key == "3871∶1683");
            Require(selected.Width == reference.Width && selected.Height == reference.Height &&
                selected.Count == 2 && groups.Count == 4 && groups.Sum(group => group.Count) == files.Length,
                "Folder ratio statistics must keep exact counts and a full-precision reference.");
            Require(Batch.NormalizedRatioLabel(distant) == Batch.NormalizedRatioLabel(reference),
                "Tolerance fixture should include a rounded-label collision.");

            Func<FolderRatioCount, decimal, IEnumerable<ImageFile>> find = (choice, tolerance) =>
                files.Where(file => Batch.Matches(file, root, "挡板", 0, 0, choice.Width, choice.Height,
                    approximateRatio: true, tolerancePercent: tolerance));
            Require(find(all, 1).SequenceEqual(new[] { exact, close, distant, portrait }),
                "All folder ratios must leave the keyword search unrestricted by ratio.");
            Require(find(selected, 0).SequenceEqual(new[] { exact }),
                "A selected folder ratio at 0% must match exactly and keep the keyword constraint.");
            Require(find(selected, 1).SequenceEqual(new[] { exact, close }),
                "Folder ratio filtering must honor 1% tolerance without matching rounded lookalikes.");
        }

        private static void VerifySearchSyntax()
        {
            foreach (string text in new[] { "1.00:0.43", "1.00：0.43", "118:24", "终端 118：24" })
            {
                string term;
                decimal width, height;
                Require(SearchQuery.TryParse(text, out term, out width, out height) && width > 0 && height > 0,
                    "Pasted ratio was not parsed: " + text);
            }
            foreach (string text in new[] { "终端 底铺 115x", "终端 115:", "终端 115 : ", "终端 115：50." })
            {
                string term;
                decimal width, height;
                Require(!SearchQuery.TryParse(text, out term, out width, out height),
                    "Incomplete dimensions were treated as a name: " + text);
            }
        }

        private static void VerifyBackups(string fixture)
        {
            string root = Path.Combine(fixture, "targets");
            string source = Path.Combine(fixture, "source.png");
            string readOnly = Path.Combine(root, "readonly.png");
            string overflow = Path.Combine(root, "overflow.png");
            string first = Path.Combine(root, "nested", "first.png");
            string remaining = Path.Combine(root, "remaining.png");
            Write(source, 8, 4, Color.Blue);
            foreach (string path in new[] { readOnly, overflow, first, remaining })
                Write(path, 8, 4, Color.Orange);
            byte[] original = File.ReadAllBytes(first);
            var failDpi = Batch.Inspect(overflow);
            var invalid = new ImageFile(failDpi.Path, failDpi.Stamp, failDpi.Width, failDpi.Height,
                new PrintResolution(double.MaxValue, double.MaxValue));
            var readonlyImage = Batch.Inspect(readOnly);
            File.SetAttributes(readOnly, File.GetAttributes(readOnly) | FileAttributes.ReadOnly);
            var issues = new List<string>();
            ReplacementRun run;
            try
            {
                using (var stop = new CancellationTokenSource())
                    run = Batch.Replace(Batch.Inspect(source),
                        new[] { readonlyImage, invalid, Batch.Inspect(first), Batch.Inspect(remaining) },
                        issues, backupRoot: root,
                        progress: (done, total, name) =>
                        {
                            Require(total == 4 && name.Length > 0, "Incorrect progress payload.");
                            if (done == 2 && name == "first.png")
                                stop.Cancel();
                        }, cancellationToken: stop.Token);
            }
            finally
            {
                File.SetAttributes(readOnly, FileAttributes.Normal);
            }
            Require(run.Processed == 3 && run.Succeeded == 1 && run.Backups.Count == 1 && issues.Count == 2
                && issues[0].Contains("文件为只读") && issues[1].Contains("DPI 超出"),
                "Read-only, overflow or cancellation interrupted the wrong files.");
            Require(new[] { readOnly, overflow, remaining }.All(path => File.ReadAllBytes(path).SequenceEqual(original)),
                "Rejected or unprocessed files changed.");
            var backup = run.Backups[0];
            Require(Path.GetDirectoryName(backup.BackupRoot) == fixture &&
                backup.BackupPath == Path.Combine(backup.BackupRoot, "nested", "first.png")
                && File.ReadAllBytes(backup.BackupPath).SequenceEqual(original)
                && !File.ReadAllBytes(first).SequenceEqual(original), "Backup was not written beside the root before replacement.");
            issues.Clear();
            Require(Batch.Restore(run.Backups, issues) == 1 && issues.Count == 0 && run.Backups.Count == 0
                && File.ReadAllBytes(first).SequenceEqual(original) && File.Exists(backup.BackupPath), "Undo did not restore original bytes.");

            run = Batch.Replace(Batch.Inspect(source), new[] { Batch.Inspect(first) }, issues, backupRoot: root);
            Write(first, 10, 5, Color.Green);
            byte[] edited = File.ReadAllBytes(first);
            Require(Batch.Restore(run.Backups, issues) == 0 && run.Backups.Count == 1
                && File.ReadAllBytes(first).SequenceEqual(edited), "Undo overwrote a later edit.");
        }

        private static void VerifyViews(string fixture)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            string root = Path.Combine(fixture, "targets");
            string source = Path.Combine(fixture, "source.png");
            Write(source, 20, 10, Color.Blue);
            for (int i = 0; i < 35; i++)
                Write(Path.Combine(root, i.ToString("00") + ".png"), 20, 10, Color.White);
            PrintResolution.Write(Path.Combine(root, "00.png"), ImageFormat.Png, null);
            using (var window = new MainWindow())
            {
                Exception failure = null;
                window.Shown += async (sender, args) =>
                {
                    try
                    {
                        await (Task)Invoke(window, "ScanFolder", root);
                        await (Task)Invoke(window, "LoadSource", source);
                        var rows = Field<ResultListView>(window, "pictures");
                        var thumbnails = Field<ThumbnailView>(window, "thumbnails");
                        var timer = Field<System.Windows.Forms.Timer>(thumbnails, "timer");
                        var failed = rows.Items[1];
                        var originalTag = (ImageFile)failed.Tag;
                        failed.Tag = new ImageFile(originalTag.Path, null, originalTag.Width, originalTag.Height,
                            originalTag.Resolution);
                        thumbnails.RefreshItems();
                        await WaitUntil(() => rows.Items[0].ImageIndex > 0 && !timer.Enabled);
                        Require(failed.ImageIndex == 0
                            && Field<HashSet<ListViewItem>>(thumbnails, "unavailable").Contains(failed)
                            && rows.Items[2].ImageIndex > 0, "Unexpected thumbnail failure interrupted adjacent images.");
                        failed.Tag = originalTag;
                        rows.EnsureVisible(rows.Items.Count - 1);
                        await WaitUntil(() => rows.Items[rows.Items.Count - 1].ImageIndex > 0 && !timer.Enabled);
                        rows.Items[0].Checked = true;
                        Field<TextBox>(window, "overwriteTolerance").Text = "-1";
                        Require(rows.CheckedItems.Count == 0 &&
                            rows.Items.Cast<ListViewItem>().All(row => row.SubItems[4].Text == "误差无效") &&
                            Field<Label>(window, "results").Text.Contains("可覆盖 0 张") &&
                            !Field<Button>(window, "replace").Enabled, "Invalid overwrite tolerance left stale UI state.");
                        Field<TextBox>(window, "overwriteTolerance").Text = "0";
                        Require(Field<Label>(window, "results").Text.Contains("可覆盖 35 张"), "Valid tolerance did not restore eligibility.");

                        bool labelFound = false;
                        using (var check = new System.Windows.Forms.Timer { Interval = 40 })
                        {
                            check.Tick += (tickSender, tickArgs) =>
                            {
                                var dialog = Application.OpenForms.Cast<Form>().FirstOrDefault(form => form.Text == "比例分组");
                                if (dialog == null)
                                    return;
                                check.Stop();
                                var list = dialog.Controls[0].Controls.OfType<ListView>().FirstOrDefault();
                                labelFound = list != null && list.Items.Count > 0 && list.Items[0].SubItems[2].Text == "1.00:0.50";
                                dialog.Close();
                            };
                            check.Start();
                            Field<Button>(window, "groupRatios").PerformClick();
                        }
                        Require(labelFound, "Group dialog did not use the normalized ratio.");
                        Require(!Field<CheckBox>(window, "backupBeforeReplace").Checked &&
                            !Field<Button>(window, "undo").Enabled, "Unexpected initial backup or undo state.");
                        VerifyResultPreview(window, rows, fixture);
                        Capture(window, Path.Combine(fixture, "default.png"));
                        window.Size = window.MinimumSize;
                        window.PerformLayout();
                        Capture(window, Path.Combine(fixture, "minimum.png"));
                        Field<ComboBox>(window, "resultView").SelectedIndex = 0;
                        VerifyResultPreview(window, rows, fixture);
                    }
                    catch (Exception error) { failure = error; }
                    finally { window.Close(); }
                };
                Application.Run(window);
                if (failure != null)
                    throw new InvalidOperationException("WinForms verification failed.", failure);
            }
        }

        private static void VerifyResultPreview(MainWindow window, ResultListView rows, string fixture)
        {
            rows.EnsureVisible(0);
            var item = rows.Items[0];
            bool details = rows.View == View.Details;
            var hitBounds = rows.GetItemRect(item.Index, details ? ItemBoundsPortion.Label : ItemBoundsPortion.Icon);
            var imagePoint = new Point(hitBounds.Left + hitBounds.Width / 2, hitBounds.Top + hitBounds.Height / 2);
            var bounds = Rectangle.Intersect(rows.ClientRectangle, item.Bounds);
            var checkbox = (from y in Enumerable.Range(bounds.Top, bounds.Height)
                            from x in Enumerable.Range(bounds.Left, bounds.Width)
                            let hit = rows.HitTest(x, y)
                            where hit.Item == item && (hit.Location & ListViewHitTestLocations.StateImage) != 0
                            select new Point(x, y)).First();
            var menu = rows.ContextMenuStrip;
            Require(menu != null && menu.Items.Cast<ToolStripItem>().Select(entry => entry.Text)
                .SequenceEqual(new[] { "查看大图", "打开所在文件夹" }), "Result context menu commands are missing.");
            Require(Invoke(window, "ResultAt", imagePoint) == item && Invoke(window, "ResultAt", new Point(0, 0)) == null,
                "Result context menu did not distinguish an item from blank space.");

            const int leftDown = 0x0201;
            const int leftUp = 0x0202;
            const int leftDoubleClick = 0x0203;
            IntPtr checkboxPosition = (IntPtr)(checkbox.X | (checkbox.Y << 16));
            int doubleClicks = 0;
            rows.ItemDoubleClicked += clicked => doubleClicks++;
            SendMessage(rows.Handle, leftDown, (IntPtr)1, checkboxPosition);
            SendMessage(rows.Handle, leftUp, IntPtr.Zero, checkboxPosition);
            Require(item.Checked, "Single checkbox click did not check the item.");
            SendMessage(rows.Handle, leftDoubleClick, (IntPtr)1, checkboxPosition);
            SendMessage(rows.Handle, leftUp, IntPtr.Zero, checkboxPosition);
            Require(!item.Checked && doubleClicks == 0, "Checkbox double-click did not preserve checkbox behavior.");

            bool opened = false;
            Exception failure = null;
            using (var check = new System.Windows.Forms.Timer { Interval = 40 })
            {
                var watch = Stopwatch.StartNew();
                check.Tick += (sender, args) =>
                {
                    var dialog = Application.OpenForms.Cast<Form>().FirstOrDefault(form => form.Text == "图片预览");
                    if (dialog == null)
                        return;
                    try
                    {
                        var layout = (TableLayoutPanel)dialog.Controls[0];
                        var canvas = layout.GetControlFromPosition(0, 2);
                        using (var image = new Bitmap(canvas.Width, canvas.Height))
                        {
                            canvas.DrawToBitmap(image, canvas.ClientRectangle);
                            if (image.GetPixel(image.Width / 2, image.Height / 2).ToArgb() != Color.White.ToArgb()
                                && watch.ElapsedMilliseconds < 8000)
                                return;
                            Require(image.GetPixel(image.Width / 2, image.Height / 2).ToArgb() == Color.White.ToArgb()
                                && image.GetPixel(4, 4).ToArgb() == canvas.BackColor.ToArgb(),
                                "Preview did not display the white sample on its gray canvas.");
                        }
                        string metadata = layout.GetControlFromPosition(0, 1).Text;
                        Require(layout.GetControlFromPosition(0, 0).Text == "00.png" && metadata.Contains("缺少 DPI")
                            && metadata.Contains("20 × 10 px") && metadata.Contains("1.00:0.50") && metadata.Contains("覆盖资格：是"),
                            "Preview metadata did not match the result: " + layout.GetControlFromPosition(0, 0).Text
                                + " / " + metadata);
                        Require(dialog.FormBorderStyle == FormBorderStyle.Sizable && dialog.Owner == window
                            && layout.GetControlFromPosition(0, 3).Controls.OfType<Button>()
                                .Any(button => button.Text == "打开所在文件夹"), "Preview dialog controls are incomplete.");
                        if (!details)
                            Capture(dialog, Path.Combine(fixture, "preview.png"));
                        int canvasWidth = canvas.Width;
                        dialog.Size = dialog.MinimumSize;
                        Require(canvas.Width < canvasWidth, "The preview canvas did not resize with the dialog.");
                        if (!details)
                            Capture(dialog, Path.Combine(fixture, "preview-minimum.png"));
                        Require((bool)Invoke(dialog, "ProcessDialogKey", Keys.Escape), "Escape did not close the preview.");
                        opened = true;
                    }
                    catch (Exception error)
                    {
                        failure = error;
                        dialog.Close();
                    }
                    check.Stop();
                };
                check.Start();
                IntPtr imagePosition = (IntPtr)(imagePoint.X | (imagePoint.Y << 16));
                SendMessage(rows.Handle, leftDoubleClick, (IntPtr)1, imagePosition);
            }
            if (failure != null)
                throw failure;
            Require(opened && doubleClicks == 1 && item.Selected && !item.Checked,
                "Double-clicking an image did not open the preview without checking it.");
        }

        private static object Invoke(object target, string name, params object[] args)
        {
            return target.GetType().GetMethod(name, BindingFlags.Instance | BindingFlags.NonPublic).Invoke(target, args);
        }

        private static void Capture(Form window, string path)
        {
            using (var image = new Bitmap(window.Width, window.Height))
            {
                window.DrawToBitmap(image, new Rectangle(Point.Empty, window.Size));
                image.Save(path, ImageFormat.Png);
            }
        }

        private static T Field<T>(object target, string name)
        {
            return (T)target.GetType().GetField(name, BindingFlags.Instance | BindingFlags.NonPublic).GetValue(target);
        }

        private static async Task WaitUntil(Func<bool> condition)
        {
            var watch = Stopwatch.StartNew();
            while (!condition() && watch.ElapsedMilliseconds < 8000)
            {
                await Task.Delay(20);
            }
            Require(condition(), "WinForms verification timed out.");
        }

        private static void SetTestPngDensity(string path, byte[] density)
        {
            PrintResolution.Write(path, ImageFormat.Png, null);
            byte[] image = File.ReadAllBytes(path);
            const int afterHeader = 33;
            using (var stream = File.Create(path))
            {
                stream.Write(image, 0, afterHeader);
                stream.Write(density, 0, density.Length);
                stream.Write(image, afterHeader, image.Length - afterHeader);
            }
        }

        private static void CheckDpi(string path, double expectedX, double expectedY)
        {
            var density = Batch.Inspect(path).Resolution;
            Require(density != null && Math.Abs(density.DpiX - expectedX) < 0.02 && Math.Abs(density.DpiY - expectedY) < 0.02,
                "Print DPI changed: " + path);
        }

        private static void Write(string path, int width, int height, Color color)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            using (var bitmap = new Bitmap(width, height))
            {
                using (Graphics graphics = Graphics.FromImage(bitmap))
                    graphics.Clear(color);
                string extension = Path.GetExtension(path);
                if (extension == ".jpg")
                    bitmap.Save(path, ImageFormat.Jpeg);
                else if (extension == ".bmp")
                    bitmap.Save(path, ImageFormat.Bmp);
                else
                    bitmap.Save(path, ImageFormat.Png);
            }
        }

        private static void CheckImage(string path, int width, int height, Color color, ImageFormat format, int tolerance)
        {
            using (var bitmap = new Bitmap(path))
            {
                Require(bitmap.Width == width && bitmap.Height == height, "Output pixel dimensions changed: " + path);
                Require(bitmap.RawFormat.Guid == format.Guid, "Output encoded format changed: " + path);
                CheckPixel(bitmap.GetPixel(0, 0), color, tolerance, path);
                CheckPixel(bitmap.GetPixel(width / 2, height / 2), color, tolerance, path);
                CheckPixel(bitmap.GetPixel(width - 1, height - 1), color, tolerance, path);
            }
        }

        private static void CheckPixel(Color actual, Color expected, int tolerance, string path)
        {
            Require(actual.A == 255 && Math.Abs(actual.R - expected.R) <= tolerance &&
                Math.Abs(actual.G - expected.G) <= tolerance && Math.Abs(actual.B - expected.B) <= tolerance,
                "Replacement did not fill the target canvas: " + path + " (" + actual + ")");
        }

        private static void Require(bool condition, string message)
        {
            if (!condition)
                throw new InvalidOperationException(message);
        }
    }
}
