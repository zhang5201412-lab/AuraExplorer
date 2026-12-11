using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Text;

namespace WhiteImageReplace
{
    internal sealed class PrintResolution
    {
        private const double MetersPerInch = 0.0254;
        private const int PngDensityType = 0x70485973;
        private const int PngImageDataType = 0x49444154;
        private const int PngEndType = 0x49454E44;
        private const int ExifXResolution = 0x011A;
        private const int ExifYResolution = 0x011B;
        private const int ExifResolutionUnit = 0x0128;

        public readonly double DpiX;
        public readonly double DpiY;

        public PrintResolution(double dpiX, double dpiY)
        {
            DpiX = dpiX;
            DpiY = dpiY;
        }

        public PrintResolution SwapAxes()
        {
            return new PrintResolution(DpiY, DpiX);
        }

        public static PrintResolution Read(Stream stream, Image image)
        {
            long position = stream.Position;
            try
            {
                using (var reader = new BinaryReader(stream, Encoding.ASCII, true))
                {
                    var format = image.RawFormat.Guid;
                    if (format == ImageFormat.Png.Guid)
                        return ReadPng(reader);
                    if (format == ImageFormat.Bmp.Guid)
                        return ReadBitmap(reader);
                    if (format == ImageFormat.Jpeg.Guid)
                        return ReadJpeg(reader);
                    return null;
                }
            }
            finally
            {
                stream.Position = position;
            }
        }

        public static void Write(string path, ImageFormat format, PrintResolution resolution)
        {
            // The destination is a newly encoded temporary file. Do not publish it until
            // its density is written and it is ready to replace the original.
            using (var stream = File.Open(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None))
            using (var reader = new BinaryReader(stream, Encoding.ASCII, true))
            {
                try
                {
                    if (format.Guid == ImageFormat.Png.Guid)
                        WritePng(reader, resolution);
                    else if (format.Guid == ImageFormat.Bmp.Guid)
                        WriteBitmap(stream, resolution);
                    else if (format.Guid == ImageFormat.Jpeg.Guid)
                        WriteJpeg(reader, resolution);
                }
                catch (OverflowException error)
                {
                    throw new OverflowException("图片的 DPI 超出文件格式可表示的范围。", error);
                }
                stream.Flush(true);
            }
        }

        private static PrintResolution FromPixelsPerMeter(double x, double y)
        {
            return x > 0 && y > 0 ? new PrintResolution(x * MetersPerInch, y * MetersPerInch) : null;
        }

        private static PrintResolution ReadBitmap(BinaryReader reader)
        {
            var stream = reader.BaseStream;
            if (stream.Length < 54)
                return null;
            stream.Position = 14;
            if (reader.ReadUInt32() < 40)
                return null;
            stream.Position = 38;
            return FromPixelsPerMeter(reader.ReadInt32(), reader.ReadInt32());
        }

        private static void WriteBitmap(FileStream stream, PrintResolution resolution)
        {
            stream.Position = 38;
            using (var writer = new BinaryWriter(stream, Encoding.ASCII, true))
            {
                writer.Write(resolution == null ? 0 : checked((int)Math.Round(resolution.DpiX / MetersPerInch)));
                writer.Write(resolution == null ? 0 : checked((int)Math.Round(resolution.DpiY / MetersPerInch)));
            }
        }

        private static long FindPngDensity(BinaryReader reader)
        {
            var stream = reader.BaseStream;
            stream.Position = 8;
            while (stream.Length - stream.Position >= 12)
            {
                long chunk = stream.Position;
                uint size = ReadBigUInt32(reader);
                uint type = ReadBigUInt32(reader);
                if (size > stream.Length - stream.Position - 4 || type == PngImageDataType || type == PngEndType)
                    break;
                if (type == PngDensityType && size == 9)
                    return chunk;
                stream.Position += size + 4L;
            }
            return -1;
        }

        private static PrintResolution ReadPng(BinaryReader reader)
        {
            long chunk = FindPngDensity(reader);
            if (chunk < 0)
                return null;
            reader.BaseStream.Position = chunk + 8;
            uint x = ReadBigUInt32(reader);
            uint y = ReadBigUInt32(reader);
            return reader.ReadByte() == 1 ? FromPixelsPerMeter(x, y) : null;
        }

        private static void WritePng(BinaryReader reader, PrintResolution resolution)
        {
            var stream = reader.BaseStream;
            long existing = FindPngDensity(reader);
            if (existing < 0 && resolution == null)
                return;

            var chunk = new byte[21];
            SetBigUInt32(chunk, 0, 9);
            SetBigUInt32(chunk, 4, PngDensityType);
            SetBigUInt32(chunk, 8, resolution == null ? 1 : checked((uint)Math.Round(resolution.DpiX / MetersPerInch)));
            SetBigUInt32(chunk, 12, resolution == null ? 1 : checked((uint)Math.Round(resolution.DpiY / MetersPerInch)));
            chunk[16] = resolution == null ? (byte)0 : (byte)1;
            uint crc = uint.MaxValue;
            for (int i = 4; i < 17; i++)
            {
                crc ^= chunk[i];
                for (int bit = 0; bit < 8; bit++)
                    crc = (crc >> 1) ^ ((crc & 1) != 0 ? 0xEDB88320u : 0u);
            }
            SetBigUInt32(chunk, 17, ~crc);

            if (existing < 0)
                Insert(stream, 33, chunk); // Immediately after the required IHDR chunk.
            else
            {
                stream.Position = existing;
                stream.Write(chunk, 0, chunk.Length);
            }
        }

        private struct JpegSegment
        {
            public int Marker;
            public long Payload;
            public int Size;
        }

        private static IEnumerable<JpegSegment> JpegSegments(BinaryReader reader)
        {
            var stream = reader.BaseStream;
            stream.Position = 2;
            while (stream.Length - stream.Position >= 4 && reader.ReadByte() == 0xFF)
            {
                byte marker;
                do { marker = reader.ReadByte(); } while (marker == 0xFF && stream.Position < stream.Length);
                if (marker == 0xDA || marker == 0xD9 || stream.Length - stream.Position < 2)
                    yield break;
                int size = (reader.ReadByte() << 8 | reader.ReadByte()) - 2;
                long payload = stream.Position;
                if (size < 0 || size > stream.Length - payload)
                    yield break;
                yield return new JpegSegment { Marker = marker, Payload = payload, Size = size };
                stream.Position = payload + size;
            }
        }

        private static bool HasJfifId(BinaryReader reader, JpegSegment segment)
        {
            return segment.Marker == 0xE0 && segment.Size >= 14 &&
                Encoding.ASCII.GetString(reader.ReadBytes(5)) == "JFIF\0";
        }

        private static PrintResolution ReadJpeg(BinaryReader reader)
        {
            PrintResolution jfif = null;
            foreach (var segment in JpegSegments(reader))
            {
                if (segment.Marker == 0xE1 && segment.Size >= 14)
                {
                    string id = Encoding.ASCII.GetString(reader.ReadBytes(6));
                    if (id == "Exif\0\0")
                    {
                        var exif = ReadExif(reader.ReadBytes(segment.Size - 6));
                        if (exif != null)
                            return exif;
                    }
                }
                else if (HasJfifId(reader, segment))
                {
                    reader.BaseStream.Position += 2;
                    byte unit = reader.ReadByte();
                    int x = reader.ReadByte() << 8 | reader.ReadByte();
                    int y = reader.ReadByte() << 8 | reader.ReadByte();
                    if ((unit == 1 || unit == 2) && x > 0 && y > 0)
                    {
                        double scale = unit == 2 ? 2.54 : 1;
                        jfif = new PrintResolution(x * scale, y * scale);
                    }
                }
            }
            return jfif;
        }

        private static PrintResolution ReadExif(byte[] tiff)
        {
            bool littleEndian = tiff[0] == 'I' && tiff[1] == 'I';
            if ((!littleEndian && (tiff[0] != 'M' || tiff[1] != 'M')) || EndianNumber(tiff, 2, 2, littleEndian) != 42)
                return null;
            uint firstDirectory = EndianNumber(tiff, 4, 4, littleEndian);
            if (firstDirectory < 8 || firstDirectory > tiff.Length - 2)
                return null;
            int entry = (int)firstDirectory;
            uint count = EndianNumber(tiff, entry, 2, littleEndian);
            entry += 2;
            if (count > (tiff.Length - entry) / 12)
                return null;
            double x = 0, y = 0;
            uint unit = 2; // TIFF defaults to inches when both resolution fields are present.
            for (int i = 0; i < count; i++, entry += 12)
            {
                uint tag = EndianNumber(tiff, entry, 2, littleEndian);
                uint type = EndianNumber(tiff, entry + 2, 2, littleEndian);
                if (EndianNumber(tiff, entry + 4, 4, littleEndian) != 1)
                    continue;
                if (tag == ExifResolutionUnit && type == 3)
                    unit = EndianNumber(tiff, entry + 8, 2, littleEndian);
                else if ((tag == ExifXResolution || tag == ExifYResolution) && type == 5)
                {
                    uint offset = EndianNumber(tiff, entry + 8, 4, littleEndian);
                    if (offset > tiff.Length - 8)
                        continue;
                    uint numerator = EndianNumber(tiff, (int)offset, 4, littleEndian);
                    uint denominator = EndianNumber(tiff, (int)offset + 4, 4, littleEndian);
                    if (denominator == 0)
                        continue;
                    if (tag == ExifXResolution)
                        x = (double)numerator / denominator;
                    else
                        y = (double)numerator / denominator;
                }
            }

            double scale = unit == 3 ? 2.54 : 1;
            return (unit == 2 || unit == 3) && x > 0 && y > 0 ? new PrintResolution(x * scale, y * scale) : null;
        }

        private static void WriteJpeg(BinaryReader reader, PrintResolution resolution)
        {
            var stream = reader.BaseStream;
            double x = resolution == null ? 1 : resolution.DpiX;
            double y = resolution == null ? 1 : resolution.DpiY;
            byte unit = resolution == null ? (byte)0 : (byte)1;
            bool needsExif = resolution != null && !(FitsJfif(x) && FitsJfif(y));
            if (needsExif && FitsJfif(x / 2.54) && FitsJfif(y / 2.54))
            {
                x /= 2.54;
                y /= 2.54;
                unit = 2;
                needsExif = false;
            }

            int xInteger = (int)Math.Min(ushort.MaxValue, Math.Max(1, Math.Round(x)));
            int yInteger = (int)Math.Min(ushort.MaxValue, Math.Max(1, Math.Round(y)));
            var density = new[] { unit, (byte)(xInteger >> 8), (byte)xInteger, (byte)(yInteger >> 8), (byte)yInteger };
            long insertion = 2;
            bool hasJfif = false;
            foreach (var segment in JpegSegments(reader))
            {
                if (!HasJfifId(reader, segment))
                    continue;
                stream.Position = segment.Payload + 7;
                stream.Write(density, 0, density.Length);
                insertion = segment.Payload + segment.Size;
                hasJfif = true;
                break;
            }

            if (!hasJfif && resolution != null)
            {
                var header = new byte[] { 0xFF, 0xE0, 0, 16, 0x4A, 0x46, 0x49, 0x46, 0, 1, 2, 0, 0, 0, 0, 0, 0, 0 };
                Array.Copy(density, 0, header, 11, density.Length);
                Insert(stream, insertion, header);
                insertion += header.Length;
            }
            if (needsExif)
                Insert(stream, insertion, CreateExif(resolution));
        }

        private static bool FitsJfif(double density)
        {
            double rounded = Math.Round(density);
            return rounded >= 1 && rounded <= ushort.MaxValue && Math.Abs(density - rounded) < 0.00000001;
        }

        private static byte[] CreateExif(PrintResolution resolution)
        {
            bool useCentimeters = Math.Max(resolution.DpiX, resolution.DpiY) > uint.MaxValue;
            double dpiScale = useCentimeters ? 2.54 : 1;
            using (var stream = new MemoryStream())
            using (var writer = new BinaryWriter(stream))
            {
                writer.Write(new byte[] { 0xFF, 0xE1, 0, 74, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x49, 0x49 });
                writer.Write((ushort)42); // TIFF little-endian marker, and the offset of its IFD.
                writer.Write(8u);
                writer.Write((ushort)3);
                WriteExifEntry(writer, ExifXResolution, 5, 50);
                WriteExifEntry(writer, ExifYResolution, 5, 58);
                WriteExifEntry(writer, ExifResolutionUnit, 3, useCentimeters ? 3u : 2u);
                writer.Write(0u); // No thumbnail directory.
                WriteExifRational(writer, resolution.DpiX / dpiScale);
                WriteExifRational(writer, resolution.DpiY / dpiScale);
                return stream.ToArray();
            }
        }

        private static void WriteExifEntry(BinaryWriter writer, ushort tag, ushort type, uint value)
        {
            writer.Write(tag);
            writer.Write(type);
            writer.Write(1u);
            writer.Write(value);
        }

        private static void WriteExifRational(BinaryWriter writer, double density)
        {
            uint denominator = (uint)Math.Max(1, Math.Min(uint.MaxValue / density, 1000000));
            writer.Write(checked((uint)Math.Max(1, Math.Round(density * denominator))));
            writer.Write(denominator);
        }

        private static uint ReadBigUInt32(BinaryReader reader)
        {
            return (uint)reader.ReadByte() << 24 | (uint)reader.ReadByte() << 16 |
                (uint)reader.ReadByte() << 8 | reader.ReadByte();
        }

        private static void SetBigUInt32(byte[] bytes, int offset, uint value)
        {
            for (int i = 3; i >= 0; i--, value >>= 8)
                bytes[offset + i] = (byte)value;
        }

        private static uint EndianNumber(byte[] bytes, int offset, int length, bool littleEndian)
        {
            uint value = 0;
            for (int i = 0; i < length; i++)
                value = (value << 8) | bytes[offset + (littleEndian ? length - 1 - i : i)];
            return value;
        }

        private static void Insert(Stream stream, long position, byte[] bytes)
        {
            // Shift only the newly encoded file, using bounded memory even for large artwork.
            var buffer = new byte[65536];
            long end = stream.Length;
            stream.SetLength(end + bytes.Length);
            while (end > position)
            {
                int count = (int)Math.Min(buffer.Length, end - position);
                end -= count;
                stream.Position = end;
                int read = 0;
                while (read < count)
                {
                    int received = stream.Read(buffer, read, count - read);
                    if (received == 0)
                        throw new EndOfStreamException();
                    read += received;
                }
                stream.Position = end + bytes.Length;
                stream.Write(buffer, 0, count);
            }
            stream.Position = position;
            stream.Write(bytes, 0, bytes.Length);
        }
    }
}
