import { PDFDocument, rgb } from 'pdf-lib';
import fs from 'fs';

async function test() {
  try {
    const existingPdfBytes = fs.readFileSync('public/certificate.pdf');
    const pdfDoc = await PDFDocument.load(existingPdfBytes);
    const pages = pdfDoc.getPages();
    const firstPage = pages[0];
    const { width, height } = firstPage.getSize();
    console.log('PDF Size:', width, 'x', height);

    const drawText = (text, percentX, percentY, fontSize) => {
      const x = (percentX / 100) * width;
      const y = height - (percentY / 100) * height;
      firstPage.drawText(text, {
        x,
        y,
        size: fontSize,
        color: rgb(0, 0, 0),
      });
    };

    drawText('Alice Smith', 35, 57.2, 18);
    drawText('Computer Science', 5.5, 62.8, 18);
    drawText('Automated System', 11, 68.5, 18);

    const pdfBytes = await pdfDoc.save();
    fs.writeFileSync('scratch/output.pdf', pdfBytes);
    console.log('PDF saved successfully!');
  } catch (err) {
    console.error('Error:', err);
  }
}

test();
