import React, { useEffect, useRef } from 'react';
import { VolumeResponse } from '../types/dicom';

interface CornerstoneViewerProps {
  volume: VolumeResponse | null;
  currentSlice: number;
  onSliceChange: (slice: number) => void;
  windowCenter: number;
  windowWidth: number;
}

const CornerstoneViewer: React.FC<CornerstoneViewerProps> = ({
  volume,
  currentSlice,
  onSliceChange,
  windowCenter,
  windowWidth,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    if (!canvasRef.current) {
      const canvas = document.createElement('canvas');
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.display = 'block';
      containerRef.current.innerHTML = '';
      containerRef.current.appendChild(canvas);
      canvasRef.current = canvas;
    }
  }, []);

  useEffect(() => {
    if (!canvasRef.current || !volume) return;

    const canvas = canvasRef.current;
    const container = containerRef.current!;
    const { info } = volume;
    const rows = info.rows;
    const cols = info.columns;
    const depth = info.depth;
    const sliceIndex = Math.max(0, Math.min(depth - 1, currentSlice));
    const sliceSize = rows * cols;
    const startIdx = sliceIndex * sliceSize;
    const sliceData = volume.volume.slice(startIdx, startIdx + sliceSize);
    const pixelData = new Int16Array(sliceData);

    const dpr = window.devicePixelRatio || 1;
    const displayWidth = container.clientWidth;
    const displayHeight = container.clientHeight;
    canvas.width = displayWidth * dpr;
    canvas.height = displayHeight * dpr;
    const ctx = canvas.getContext('2d')!;

    const wc = windowCenter;
    const ww = windowWidth;
    const low = wc - ww / 2;
    const high = wc + ww / 2;

    const imgData = ctx.createImageData(cols, rows);
    for (let i = 0; i < sliceSize; i++) {
      let v = pixelData[i];
      if (v < low) v = low;
      if (v > high) v = high;
      const normalized = ((v - low) / (ww || 1)) * 255;
      const val = Math.max(0, Math.min(255, Math.floor(normalized)));
      const idx = i * 4;
      imgData.data[idx] = val;
      imgData.data[idx + 1] = val;
      imgData.data[idx + 2] = val;
      imgData.data[idx + 3] = 255;
    }

    const tmpCanvas = document.createElement('canvas');
    tmpCanvas.width = cols;
    tmpCanvas.height = rows;
    const tmpCtx = tmpCanvas.getContext('2d')!;
    tmpCtx.putImageData(imgData, 0, 0);

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const scaleX = canvas.width / cols;
    const scaleY = canvas.height / rows;
    const scale = Math.min(scaleX, scaleY);
    const drawW = cols * scale;
    const drawH = rows * scale;
    const offsetX = (canvas.width - drawW) / 2;
    const offsetY = (canvas.height - drawH) / 2;

    ctx.drawImage(tmpCanvas, offsetX, offsetY, drawW, drawH);

    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(10 * dpr, 10 * dpr, 220 * dpr, 95 * dpr);
    ctx.fillStyle = '#00ff00';
    ctx.font = `${14 * dpr}px monospace`;
    ctx.fillText(`Slice: ${sliceIndex + 1} / ${depth}`, 22 * dpr, 34 * dpr);
    ctx.fillText(`WC: ${wc}   WW: ${ww}`, 22 * dpr, 58 * dpr);
    ctx.fillText(`Size: ${cols} x ${rows}`, 22 * dpr, 82 * dpr);
  }, [volume, currentSlice, windowCenter, windowWidth]);

  useEffect(() => {
    if (!containerRef.current || !volume) return;
    const el = containerRef.current;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? 1 : -1;
      const newSlice = Math.max(0, Math.min(volume.info.depth - 1, currentSlice + delta));
      onSliceChange(newSlice);
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [volume, currentSlice, onSliceChange]);

  return (
    <div
      ref={containerRef}
      style={{
        width: '100%',
        height: '100%',
        background: '#000',
        cursor: 'crosshair',
        position: 'relative',
        overflow: 'hidden',
      }}
    />
  );
};

export default CornerstoneViewer;
