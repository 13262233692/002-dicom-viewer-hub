import React, { useEffect, useRef, useState, useCallback } from 'react';
import { VolumeResponse, MprPlane } from '../types/dicom';
import { WebGLVolumeRenderer } from '../renderers/WebGLVolumeRenderer';

interface MprViewerProps {
  volume: VolumeResponse | null;
  plane: MprPlane;
  windowCenter: number;
  windowWidth: number;
  onSliceChange?: (slice: number) => void;
  show3D?: boolean;
}

const PLANE_TO_INDEX: Record<MprPlane, number> = {
  axial: 0,
  sagittal: 1,
  coronal: 2,
};

const PLANE_LABELS: Record<MprPlane, string> = {
  axial: 'Axial (横断面)',
  sagittal: 'Sagittal (矢状面)',
  coronal: 'Coronal (冠状面)',
};

const MprViewer: React.FC<MprViewerProps> = ({
  volume,
  plane,
  windowCenter,
  windowWidth,
  onSliceChange,
  show3D = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<WebGLVolumeRenderer | null>(null);
  const [slice, setSlice] = useState(0.5);
  const isDragging = useRef(false);
  const lastY = useRef(0);

  const getMaxSlice = useCallback(() => {
    if (!volume) return 64;
    const info = volume.info;
    switch (plane) {
      case 'axial':
        return info.depth;
      case 'sagittal':
        return info.columns;
      case 'coronal':
        return info.rows;
      default:
        return info.depth;
    }
  }, [volume, plane]);

  const renderFrame = useCallback(() => {
    if (!rendererRef.current || !volume) return;
    const planeIdx = PLANE_TO_INDEX[plane];
    rendererRef.current.render(
      planeIdx,
      slice,
      windowCenter,
      windowWidth,
      show3D,
    );
  }, [volume, plane, slice, windowCenter, windowWidth, show3D]);

  useEffect(() => {
    if (!canvasRef.current) return;

    try {
      rendererRef.current = new WebGLVolumeRenderer(canvasRef.current);
    } catch (e) {
      console.error('Failed to create WebGL renderer:', e);
    }

    return () => {
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!rendererRef.current || !volume) return;

    const { info } = volume;
    const arr = new Float32Array(volume.volume);
    const voxelSpacing = info.pixelSpacing || [1, 1];
    const thickness = info.sliceThickness || 1;

    rendererRef.current.setVolume(
      arr,
      info.columns,
      info.rows,
      info.depth,
      voxelSpacing[0] || 1,
      voxelSpacing[1] || 1,
      thickness,
    );
  }, [volume]);

  useEffect(() => {
    renderFrame();
  }, [renderFrame]);

  useEffect(() => {
    setSlice(0.5);
  }, [plane]);

  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      e.preventDefault();
      const maxS = getMaxSlice();
      const delta = (e.deltaY > 0 ? 1 : -1) / Math.max(1, maxS);
      const newSlice = Math.max(0, Math.min(1, slice + delta));
      setSlice(newSlice);
      if (onSliceChange) {
        onSliceChange(Math.round(newSlice * maxS));
      }
    },
    [slice, getMaxSlice, onSliceChange],
  );

  const handleMouseDown = (e: React.MouseEvent) => {
    isDragging.current = true;
    lastY.current = e.clientY;
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging.current) return;
    const dy = e.clientY - lastY.current;
    lastY.current = e.clientY;
    const maxS = getMaxSlice();
    const delta = -dy / Math.max(100, maxS);
    const newSlice = Math.max(0, Math.min(1, slice + delta));
    setSlice(newSlice);
    if (onSliceChange) {
      onSliceChange(Math.round(newSlice * maxS));
    }
  };

  const handleMouseUp = () => {
    isDragging.current = false;
  };

  const handleMouseLeave = () => {
    isDragging.current = false;
  };

  const maxSlice = getMaxSlice();
  const currentSlice = Math.round(slice * maxSlice);

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        background: '#000',
        overflow: 'hidden',
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          cursor: show3D ? 'default' : 'ns-resize',
        }}
        onWheel={handleWheel}
        onMouseDown={!show3D ? handleMouseDown : undefined}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
      />
      <div
        style={{
          position: 'absolute',
          top: 8,
          left: 8,
          padding: '8px 12px',
          background: 'rgba(0,0,0,0.75)',
          borderRadius: 4,
          fontSize: 12,
          fontFamily: 'monospace',
          color: '#00ff00',
          pointerEvents: 'none',
        }}
      >
        <div style={{ fontSize: 13, marginBottom: 4, color: '#ffdd66' }}>
          {show3D ? '3D MIP (最大密度投影)' : PLANE_LABELS[plane]}
        </div>
        {!show3D && (
          <div>
            Slice: {currentSlice + 1} / {maxSlice + 1}
          </div>
        )}
        <div>WC: {windowCenter}  WW: {windowWidth}</div>
        <div style={{ marginTop: 4, fontSize: 10, color: '#888' }}>
          {show3D ? '' : '拖动或滚轮切换切面'}
        </div>
      </div>
    </div>
  );
};

export default MprViewer;
