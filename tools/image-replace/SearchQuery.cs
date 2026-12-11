using System;
using System.Globalization;
using System.Text.RegularExpressions;

namespace WhiteImageReplace
{
    internal static class SearchQuery
    {
        private const string PositiveNumber = @"[0-9]+(?:\.[0-9]+)?";
        private const string Unit = @"(?:cm|厘米)?";
        private const string Separator = @"[×xｘ*:：]";
        private const string Dimensions = "(" + PositiveNumber + @")\s*" + Unit + @"\s*" + Separator +
            @"\s*(" + PositiveNumber + @")\s*" + Unit;
        private const RegexOptions CompareOptions = RegexOptions.IgnoreCase | RegexOptions.CultureInvariant;
        private static readonly Regex Size = new Regex("^" + Dimensions + "$", CompareOptions);
        private static readonly Regex NameAndSize = new Regex(@"^(.+?)\s+" + Dimensions + "$", CompareOptions);
        private static readonly Regex LooksLikeSize = new Regex(
            @"^[+-]?[0-9.]+\s*" + Unit + @"\s*" + Separator, CompareOptions);
        private static readonly Regex IncompleteSize = new Regex(
            @"(?:^|\s)[+-]?[0-9.]+\s*" + Unit + @"\s*" + Separator + @"\s*(?:[0-9]+\.)?$", CompareOptions);

        public static bool TryPositiveDecimal(string text, out decimal value)
        {
            return decimal.TryParse(text, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out value)
                && value > 0;
        }

        public static bool TryParse(string text, out string keyword, out decimal widthCm, out decimal heightCm)
        {
            keyword = text.Trim();
            widthCm = heightCm = 0;
            int comma = keyword.LastIndexOfAny(new[] { ',', '，' });
            string suffix = keyword.Substring(comma + 1).Trim();
            var match = Size.Match(suffix);
            if (match.Success)
            {
                keyword = comma < 0 ? "" : keyword.Substring(0, comma).Trim();
                return TryReadSize(match, 1, out widthCm, out heightCm);
            }
            if (LooksLikeSize.IsMatch(suffix))
                return false;

            match = NameAndSize.Match(keyword);
            if (!match.Success)
                return !IncompleteSize.IsMatch(suffix);

            keyword = match.Groups[1].Value.Trim();
            return TryReadSize(match, 2, out widthCm, out heightCm);
        }

        private static bool TryReadSize(Match match, int firstGroup, out decimal width, out decimal height)
        {
            height = 0;
            return TryPositiveDecimal(match.Groups[firstGroup].Value, out width) &&
                TryPositiveDecimal(match.Groups[firstGroup + 1].Value, out height);
        }

        public static bool MatchesName(string relativePath, string keyword)
        {
            if (string.IsNullOrWhiteSpace(keyword))
                return true;
            keyword = keyword.Trim();
            if (relativePath.IndexOf(keyword, StringComparison.OrdinalIgnoreCase) >= 0)
                return true;

            string[] words = keyword.Split((char[])null, StringSplitOptions.RemoveEmptyEntries);
            if (words.Length > 1)
            {
                foreach (string component in relativePath.Split('\\', '/'))
                {
                    if (ContainsAll(component, words))
                        return true;
                }
                return false;
            }

            if (keyword.Length < 4 || !IsChinesePhrase(keyword))
                return false;

            // Allow one inserted qualifier, such as a brand between 终端 and 底铺.
            string[] components = relativePath.Split('\\', '/');
            for (int split = 2; split <= keyword.Length - 2; split++)
            {
                string[] parts = { keyword.Substring(0, split), keyword.Substring(split) };
                foreach (string component in components)
                {
                    if (ContainsInOrder(component, parts))
                        return true;
                }
            }
            return false;
        }

        private static bool ContainsInOrder(string component, string[] words)
        {
            int start = 0;
            foreach (string word in words)
            {
                int found = component.IndexOf(word, start, StringComparison.OrdinalIgnoreCase);
                if (found < 0)
                    return false;
                start = found + word.Length;
            }
            return true;
        }

        private static bool ContainsAll(string component, string[] words)
        {
            foreach (string word in words)
            {
                if (component.IndexOf(word, StringComparison.OrdinalIgnoreCase) < 0)
                    return false;
            }
            return true;
        }

        private static bool IsChinesePhrase(string text)
        {
            foreach (char character in text)
            {
                if ((character < '\u4E00' || character > '\u9FFF') && (character < '\u3400' || character > '\u4DBF'))
                    return false;
            }
            return true;
        }
    }
}
