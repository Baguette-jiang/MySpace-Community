// Render the same two leaves as public/sprout.svg at native Windows icon sizes.
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;

static class MakeIcon {
    static byte[] Render(int size) {
        using (var image = new Bitmap(size, size))
        using (var g = Graphics.FromImage(image))
        using (var fill = new SolidBrush(Color.FromArgb(17,107,114)))
        using (var lime = new SolidBrush(Color.FromArgb(196,241,189)))
        using (var shape = new GraphicsPath())
        using (var memory = new MemoryStream()) {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.ScaleTransform(size / 40f, size / 40f);
            shape.AddArc(0,0,22,22,180,90);
            shape.AddArc(18,0,22,22,270,90);
            shape.AddArc(18,18,22,22,0,90);
            shape.AddArc(0,18,22,22,90,90);
            shape.CloseFigure();
            g.FillPath(fill, shape);
            shape.Reset();
            shape.AddBezier(19,26,9,26,7,20,7,15);
            shape.AddBezier(7,15,14,15,20,19,19,26);
            g.FillPath(lime, shape);
            shape.Reset();
            shape.AddBezier(19,31,17,19,21,10,33,8);
            shape.AddBezier(33,8,32,17,30,21,23,23);
            shape.AddBezier(23,23,24,19,26,16,28,14);
            shape.AddBezier(28,14,21,20,21,25,22,31);
            g.FillPath(Brushes.White, shape);
            image.Save(memory, ImageFormat.Png);
            return memory.ToArray();
        }
    }
    public static void Main(string[] args) {
        int[] sizes = {16,24,32,48,64,128,256};
        byte[][] png = Array.ConvertAll(sizes, Render);
        using (var w = new BinaryWriter(File.Create(args[0]))) {
            w.Write((ushort)0); w.Write((ushort)1); w.Write((ushort)sizes.Length);
            int offset = 6 + 16*sizes.Length;
            for (int i=0; i<sizes.Length; i++) {
                w.Write((byte)sizes[i]); w.Write((byte)sizes[i]);
                w.Write((ushort)0); w.Write((ushort)1); w.Write((ushort)32);
                w.Write(png[i].Length); w.Write(offset);
                offset += png[i].Length;
            }
            foreach (byte[] bytes in png) w.Write(bytes);
        }
    }
}
