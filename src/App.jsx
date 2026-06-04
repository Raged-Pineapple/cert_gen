import { useState, useRef, useEffect, useCallback } from 'react';
import { PDFDocument, rgb } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';

// Set up the worker
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

function App() {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const [pdfLoaded, setPdfLoaded] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });

  const [name, setName] = useState('');
  const [branch, setBranch] = useState('');
  const [projectTitle, setProjectTitle] = useState('');

  const renderTaskRef = useRef(null);
  const isRenderingRef = useRef(false);

  const renderPdf = useCallback(async (signal) => {
    // Prevent concurrent renders on the same canvas
    if (isRenderingRef.current) {
      console.log('[CertGen] Render already in progress, skipping.');
      return;
    }

    try {
      isRenderingRef.current = true;
      console.log('[CertGen] Starting PDF load...');

      // Cancel any previous render task
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch (e) { /* ignore */ }
        renderTaskRef.current = null;
      }

      const loadingTask = pdfjsLib.getDocument('/certificate.pdf');
      const pdf = await loadingTask.promise;

      if (signal?.aborted) { isRenderingRef.current = false; return; }
      console.log('[CertGen] PDF loaded, pages:', pdf.numPages);

      const page = await pdf.getPage(1);

      if (signal?.aborted) { isRenderingRef.current = false; return; }
      console.log('[CertGen] Page 1 loaded');

      // Use a fixed desired display width
      const desiredWidth = Math.min(window.innerWidth - 20, 1000);

      const viewport = page.getViewport({ scale: 1 });
      const displayWidth = desiredWidth;
      const displayHeight = (viewport.height / viewport.width) * desiredWidth;

      setDimensions({ width: displayWidth, height: displayHeight });

      // Render at 2x for crispness on desktop, 1x on mobile for performance
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      const scale = (displayWidth / viewport.width) * pixelRatio;
      const scaledViewport = page.getViewport({ scale });

      const canvas = canvasRef.current;
      if (!canvas || signal?.aborted) { isRenderingRef.current = false; return; }

      const context = canvas.getContext('2d');
      canvas.width = scaledViewport.width;
      canvas.height = scaledViewport.height;

      console.log('[CertGen] Rendering to canvas', canvas.width, 'x', canvas.height);

      const task = page.render({
        canvasContext: context,
        viewport: scaledViewport,
      });
      renderTaskRef.current = task;

      await task.promise;

      if (signal?.aborted) { isRenderingRef.current = false; return; }
      console.log('[CertGen] Render complete!');
      setPdfLoaded(true);
    } catch (err) {
      if (err.name === 'RenderingCancelledException') {
        console.log('[CertGen] Previous render cancelled (expected).');
      } else {
        console.error('[CertGen] PDF render error:', err);
        setLoadError(err.message || 'Failed to load PDF');
      }
    } finally {
      isRenderingRef.current = false;
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    renderPdf(controller.signal);

    let resizeTimeout;
    const handleResize = () => {
      clearTimeout(resizeTimeout);
      resizeTimeout = setTimeout(() => {
        if (renderTaskRef.current) {
          try { renderTaskRef.current.cancel(); } catch (e) { /* ignore */ }
          renderTaskRef.current = null;
        }
        isRenderingRef.current = false;
        renderPdf(controller.signal);
      }, 300);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      controller.abort();
      clearTimeout(resizeTimeout);
      if (renderTaskRef.current) {
        try { renderTaskRef.current.cancel(); } catch (e) { /* ignore */ }
        renderTaskRef.current = null;
      }
      isRenderingRef.current = false;
      window.removeEventListener('resize', handleResize);
    };
  }, [renderPdf]);

  const downloadPdf = async () => {
    try {
      console.log('[CertGen] Download started. Name:', name, 'Branch:', branch, 'Title:', projectTitle);

      const response = await fetch('/certificate.pdf');
      if (!response.ok) throw new Error(`Failed to fetch PDF: ${response.status}`);
      const existingPdfBytes = await response.arrayBuffer();

      const pdfDoc = await PDFDocument.load(existingPdfBytes);
      const pages = pdfDoc.getPages();
      const firstPage = pages[0];
      const { width, height } = firstPage.getSize();
      console.log('[CertGen] PDF dimensions:', width, 'x', height);

      const drawText = (text, percentX, percentY, fontSize) => {
        if (!text) return; // skip empty fields
        const x = (percentX / 100) * width;
        const y = height - (percentY / 100) * height;
        firstPage.drawText(text, {
          x,
          y,
          size: fontSize,
          color: rgb(0, 0, 0),
        });
      };

      drawText(name, 35, 57.2, 18);
      drawText(branch, 5.5, 62.8, 18);
      drawText(projectTitle, 11, 68.5, 18);

      const pdfBytes = await pdfDoc.save();
      console.log('[CertGen] PDF saved, size:', pdfBytes.length, 'bytes');

      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'certificate_filled.pdf';
      document.body.appendChild(link);
      link.click();
      // Clean up after a short delay
      setTimeout(() => {
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      }, 100);

      console.log('[CertGen] Download triggered successfully');
    } catch (err) {
      console.error('[CertGen] Error generating PDF:', err);
      alert('Failed to generate PDF: ' + err.message);
    }
  };

  return (
    <div className="app-container">
      <div className="header">
        <h1>RNS Institute Of Technology</h1>
        <p>Fill in the details directly on the certificate and download it.</p>
        <button className="download-btn" onClick={downloadPdf}>
          Download PDF
        </button>
      </div>

      {loadError && (
        <div style={{ color: 'red', padding: '1rem', textAlign: 'center' }}>
          Error loading PDF: {loadError}
        </div>
      )}

      <div
        className="pdf-wrapper"
        ref={containerRef}
        style={{
          width: dimensions.width ? `${dimensions.width}px` : 'auto',
          '--pdf-width': `${dimensions.width || 1000}px`
        }}
      >
        <canvas ref={canvasRef} className="pdf-canvas" />

        {/* Input Overlays — only shown once PDF is loaded */}
        {pdfLoaded && dimensions.width > 0 && (
          <div
            className="pdf-overlay"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              pointerEvents: 'none'
            }}
          >
            <input
              type="text"
              className="cert-input name-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your Name"
              spellCheck="false"
              style={{ pointerEvents: 'auto' }}
            />
            <input
              type="text"
              className="cert-input branch-input"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              placeholder="Branch & Section"
              spellCheck="false"
              style={{ pointerEvents: 'auto' }}
            />
            <input
              type="text"
              className="cert-input title-input"
              value={projectTitle}
              onChange={(e) => setProjectTitle(e.target.value)}
              placeholder="Project Title"
              spellCheck="false"
              style={{ pointerEvents: 'auto' }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
