import type { Note } from '../types';
import { formatDate, formatDuration } from '../utils';
import { computeNumberedIndices, decodeRichNote, getImageById, getNoteImages } from './noteFormat';

export function sanitizePdfFilename(raw: string, fallback = 'nerdstream-notes'): string {
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${clean || fallback}.pdf`;
}

export function buildPdfFilename(note: Note): string {
  const doc = decodeRichNote(note.content);
  return sanitizePdfFilename(doc.title || note.video?.title || 'nerdstream-note', 'nerdstream-note');
}

export function formatPdfText(text: string): string {
  return text
    .replace(/@\[(\d{1,2}:\d{2}(?::\d{2})?)\]/g, '[$1]')
    // Strip characters outside Latin-1/Windows-1252 so standard Helvetica renders cleanly
    .replace(/[^\x09\x0A\x0D\x20-\xFF\u2022]/g, '');
}

async function loadImageForPdf(src: string): Promise<{ dataUrl: string; format: 'JPEG' | 'PNG'; width: number; height: number } | null> {
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed'));
      el.src = src;
    });
    const width = Math.max(1, img.naturalWidth || img.width);
    const height = Math.max(1, img.naturalHeight || img.height);
    if (src.startsWith('data:image/jpeg') || src.startsWith('data:image/jpg')) {
      return { dataUrl: src, format: 'JPEG', width, height };
    }
    if (src.startsWith('data:image/png')) {
      return { dataUrl: src, format: 'PNG', width, height };
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, width, height);
    return { dataUrl: canvas.toDataURL('image/jpeg', 0.85), format: 'JPEG', width, height };
  } catch {
    return null;
  }
}

export async function downloadNotesAsPdf(
  notes: Note[],
  options: { filename?: string; headerLabel?: string } = {},
): Promise<void> {
  if (!notes.length) return;
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });

  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 44;
  const maxW = pageW - margin * 2;
  const bottomLimit = pageH - 52;
  let y = 52;

  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimit) {
      pdf.addPage();
      y = 52;
    }
  };

  const drawTextLines = (
    text: string,
    opts: {
      x?: number;
      width?: number;
      size?: number;
      style?: 'normal' | 'bold' | 'italic';
      color?: [number, number, number];
      lineHeight?: number;
      gapAfter?: number;
      prefix?: string;
      prefixX?: number;
      prefixColor?: [number, number, number];
    } = {},
  ) => {
    const clean = formatPdfText(text).trim();
    if (!clean) return;
    const x = opts.x ?? margin;
    const width = opts.width ?? maxW;
    const size = opts.size ?? 10.5;
    const lineHeight = opts.lineHeight ?? size * 1.45;
    pdf.setFont('helvetica', opts.style ?? 'normal');
    pdf.setFontSize(size);
    const lines = pdf.splitTextToSize(clean, width) as string[];
    for (let i = 0; i < lines.length; i++) {
      ensureSpace(lineHeight);
      if (i === 0 && opts.prefix) {
        const pc = opts.prefixColor ?? opts.color ?? [25, 30, 38];
        pdf.setTextColor(pc[0], pc[1], pc[2]);
        pdf.text(opts.prefix, opts.prefixX ?? margin, y);
      }
      const c = opts.color ?? [25, 30, 38];
      pdf.setTextColor(c[0], c[1], c[2]);
      pdf.text(lines[i], x, y);
      y += lineHeight;
    }
    y += opts.gapAfter ?? 4;
  };

  // Top document banner
  pdf.setFillColor(26, 127, 75);
  pdf.rect(margin, y - 14, maxW, 3, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.setTextColor(26, 127, 75);
  pdf.text(formatPdfText(options.headerLabel || 'NerdStream Study Notes'), margin, y);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(110, 118, 128);
  pdf.text(formatDate(new Date().toISOString()), pageW - margin, y, { align: 'right' });
  y += 22;

  for (let ni = 0; ni < notes.length; ni++) {
    const n = notes[ni];
    if (ni > 0) {
      ensureSpace(56);
      pdf.setDrawColor(220, 224, 230);
      pdf.line(margin, y, pageW - margin, y);
      y += 20;
    }

    const doc = decodeRichNote(n.content);
    const numbers = computeNumberedIndices(doc.blocks);

    // Note title
    if (doc.title.trim()) {
      drawTextLines(doc.title, {
        size: 16,
        style: 'bold',
        color: [15, 18, 24],
        lineHeight: 22,
        gapAfter: 4,
      });
    }

    // Video context & timestamp meta
    const metaParts: string[] = [];
    if (n.video?.title) metaParts.push(n.video.title);
    if (n.video?.channel_name) metaParts.push(n.video.channel_name);
    if (n.video?.duration_seconds) metaParts.push(formatDuration(n.video.duration_seconds));
    metaParts.push(`Updated ${formatDate(n.updated_at || n.created_at)}`);
    drawTextLines(metaParts.join('  •  '), {
      size: 9,
      color: [100, 108, 120],
      lineHeight: 13,
      gapAfter: 10,
    });

    // Structured blocks
    for (let idx = 0; idx < doc.blocks.length; idx++) {
      const b = doc.blocks[idx];

      if (b.type === 'image') {
        const src = getImageById(b.imgId);
        if (!src) continue;
        const imgData = await loadImageForPdf(src);
        if (!imgData) continue;
        const targetW = b.size === 'medium' ? Math.min(280, maxW) : maxW;
        const targetH = Math.min(340, (imgData.height / imgData.width) * targetW);
        ensureSpace(targetH + (b.text ? 24 : 10));
        pdf.addImage(imgData.dataUrl, imgData.format, margin, y, targetW, targetH);
        y += targetH + 6;
        if (b.text?.trim()) {
          drawTextLines(b.text, { size: 9, style: 'italic', color: [100, 108, 120], lineHeight: 13, gapAfter: 8 });
        } else {
          y += 4;
        }
        continue;
      }

      if (b.type === 'h1') {
        y += 4;
        drawTextLines(b.text, { size: 13.5, style: 'bold', color: [26, 127, 75], lineHeight: 19, gapAfter: 4 });
      } else if (b.type === 'h2') {
        y += 2;
        drawTextLines(b.text, { size: 11.5, style: 'bold', color: [35, 42, 52], lineHeight: 16, gapAfter: 3 });
      } else if (b.type === 'bullet') {
        drawTextLines(b.text, {
          x: margin + 16,
          width: maxW - 16,
          prefix: '•',
          prefixX: margin + 4,
          prefixColor: [26, 127, 75],
          gapAfter: 3,
        });
      } else if (b.type === 'numbered') {
        drawTextLines(b.text, {
          x: margin + 22,
          width: maxW - 22,
          prefix: `${numbers[idx]}.`,
          prefixX: margin + 2,
          prefixColor: [26, 127, 75],
          gapAfter: 3,
        });
      } else if (b.type === 'check') {
        const clean = formatPdfText(b.text).trim();
        if (!clean) continue;
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(10.5);
        const lines = pdf.splitTextToSize(clean, maxW - 22) as string[];
        const lineH = 15.2;
        ensureSpace(lineH);
        const boxY = y - 8.5;
        if (b.checked) {
          pdf.setFillColor(26, 127, 75);
          pdf.setDrawColor(26, 127, 75);
          pdf.roundedRect(margin + 2, boxY, 10, 10, 2, 2, 'FD');
          pdf.setDrawColor(255, 255, 255);
          pdf.setLineWidth(1.4);
          pdf.line(margin + 4.3, boxY + 5.2, margin + 6.3, boxY + 7.4);
          pdf.line(margin + 6.3, boxY + 7.4, margin + 9.8, boxY + 3.0);
          pdf.setLineWidth(0.5);
        } else {
          pdf.setDrawColor(125, 134, 148);
          pdf.roundedRect(margin + 2, boxY, 10, 10, 2, 2, 'S');
        }
        const textColor: [number, number, number] = b.checked ? [125, 134, 148] : [25, 30, 38];
        for (let li = 0; li < lines.length; li++) {
          if (li > 0) ensureSpace(lineH);
          pdf.setTextColor(textColor[0], textColor[1], textColor[2]);
          pdf.text(lines[li], margin + 20, y);
          y += lineH;
        }
        y += 3;
      } else {
        drawTextLines(b.text, { gapAfter: 5 });
      }
    }

    // Legacy attached screenshots if any
    const legacy = getNoteImages(n.id);
    for (const src of legacy) {
      const imgData = await loadImageForPdf(src);
      if (!imgData) continue;
      const targetW = Math.min(340, maxW);
      const targetH = Math.min(260, (imgData.height / imgData.width) * targetW);
      ensureSpace(targetH + 10);
      pdf.addImage(imgData.dataUrl, imgData.format, margin, y, targetW, targetH);
      y += targetH + 8;
    }
  }

  // Footer page numbering
  const totalPages = pdf.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    pdf.setPage(p);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(135, 142, 152);
    pdf.text(`Page ${p} of ${totalPages}  •  NerdStream`, pageW / 2, pageH - 22, { align: 'center' });
  }

  const filename = options.filename || (notes.length === 1 ? buildPdfFilename(notes[0]) : 'nerdstream-notes.pdf');
  pdf.save(filename);
}
