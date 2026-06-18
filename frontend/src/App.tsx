import React, { useEffect, useState, useCallback } from 'react';
import { getStudies, getSeries, getVolume } from './services/dicomApi';
import { VolumeResponse, Study, Series, MprPlane } from './types/dicom';
import MprViewer from './components/MprViewer';
import CornerstoneViewer from './components/CornerstoneViewer';

type ViewMode = 'mpr' | 'slice2d';

const App: React.FC = () => {
  const [studies, setStudies] = useState<Study[]>([]);
  const [series, setSeries] = useState<Series[]>([]);
  const [selectedStudy, setSelectedStudy] = useState<string | null>(null);
  const [selectedSeries, setSelectedSeries] = useState<string | null>(null);
  const [volume, setVolume] = useState<VolumeResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('mpr');
  const [currentPlane, setCurrentPlane] = useState<MprPlane>('axial');
  const [currentSlice, setCurrentSlice] = useState(0);
  const [windowCenter, setWindowCenter] = useState(40);
  const [windowWidth, setWindowWidth] = useState(400);

  useEffect(() => {
    const load = async () => {
      try {
        const s = await getStudies();
        setStudies(s);
        if (s.length > 0) {
          setSelectedStudy(s[0].studyInstanceUID);
        }
      } catch (e: any) {
        setError(e.message);
      }
    };
    load();
  }, []);

  useEffect(() => {
    if (!selectedStudy) return;
    const load = async () => {
      try {
        const s = await getSeries(selectedStudy);
        setSeries(s);
        if (s.length > 0) {
          setSelectedSeries(s[0].seriesInstanceUID);
        }
      } catch (e: any) {
        setError(e.message);
      }
    };
    load();
  }, [selectedStudy]);

  const loadVolume = useCallback(async () => {
    if (!selectedStudy || !selectedSeries) return;
    setLoading(true);
    setError(null);
    try {
      const start = Date.now();
      const v = await getVolume(selectedStudy, selectedSeries);
      console.log(
        `Volume loaded: ${v.info.columns}x${v.info.rows}x${v.info.depth}, total voxels: ${v.volume.length}, time: ${Date.now() - start}ms`,
      );
      setVolume(v);
      setCurrentSlice(Math.floor(v.info.depth / 2));

      if (v.info.windowCenter && v.info.windowCenter.length > 0) {
        setWindowCenter(v.info.windowCenter[0]);
      }
      if (v.info.windowWidth && v.info.windowWidth.length > 0) {
        setWindowWidth(v.info.windowWidth[0]);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [selectedStudy, selectedSeries]);

  useEffect(() => {
    if (selectedStudy && selectedSeries) {
      loadVolume();
    }
  }, [selectedStudy, selectedSeries]);

  const planes: MprPlane[] = ['axial', 'sagittal', 'coronal'];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100%' }}>
      <div
        style={{
          padding: '10px 16px',
          background: '#161b22',
          borderBottom: '1px solid #30363d',
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ fontSize: 16, fontWeight: 600, color: '#58a6ff' }}>
          DICOM Viewer Hub - 医疗影像多平面重建
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ color: '#8b949e', fontSize: 13 }}>检查:</span>
          <select
            value={selectedStudy || ''}
            onChange={(e) => setSelectedStudy(e.target.value)}
            style={{
              background: '#0d1117',
              color: '#e6edf3',
              border: '1px solid #30363d',
              borderRadius: 4,
              padding: '4px 8px',
              fontSize: 12,
              minWidth: 220,
            }}
          >
            {studies.map((s) => (
              <option key={s.studyInstanceUID} value={s.studyInstanceUID}>
                {s.studyDescription || 'Study'} | {s.studyDate || ''} | {s.modalities?.join(',') || ''}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ color: '#8b949e', fontSize: 13 }}>序列:</span>
          <select
            value={selectedSeries || ''}
            onChange={(e) => setSelectedSeries(e.target.value)}
            style={{
              background: '#0d1117',
              color: '#e6edf3',
              border: '1px solid #30363d',
              borderRadius: 4,
              padding: '4px 8px',
              fontSize: 12,
              minWidth: 200,
            }}
          >
            {series.map((s) => (
              <option key={s.seriesInstanceUID} value={s.seriesInstanceUID}>
                {s.seriesDescription || 'Series'} | {s.modality || ''} | {s.numberOfInstances} frames
              </option>
            ))}
          </select>
        </div>

        <button
          onClick={loadVolume}
          disabled={loading}
          style={{
            background: '#238636',
            color: '#fff',
            border: 'none',
            padding: '5px 14px',
            borderRadius: 4,
            cursor: loading ? 'wait' : 'pointer',
            fontSize: 12,
          }}
        >
          {loading ? '加载中...' : '重新加载'}
        </button>

        <div style={{ display: 'flex', gap: 4, marginLeft: 8 }}>
          <button
            onClick={() => setViewMode('mpr')}
            style={{
              background: viewMode === 'mpr' ? '#1f6feb' : '#21262d',
              color: '#fff',
              border: '1px solid #30363d',
              padding: '4px 12px',
              borderRadius: 4,
              cursor: 'pointer',
              fontSize: 12,
            }}
          >
            MPR 三视图
          </button>
          <button
            onClick={() => setViewMode('slice2d')}
            style={{
              background: viewMode === 'slice2d' ? '#1f6feb' : '#21262d',
              color: '#fff',
              border: '1px solid #30363d',
              padding: '4px 12px',
              borderRadius: 4,
              cursor: 'pointer',
              fontSize: 12,
            }}
          >
            2D 切片
          </button>
        </div>

        <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginLeft: 'auto' }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <span style={{ color: '#8b949e', fontSize: 12 }}>窗位 WC:</span>
            <input
              type="number"
              value={windowCenter}
              onChange={(e) => setWindowCenter(Number(e.target.value))}
              style={{
                width: 70,
                background: '#0d1117',
                color: '#e6edf3',
                border: '1px solid #30363d',
                borderRadius: 3,
                padding: '3px 6px',
                fontSize: 12,
              }}
            />
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <span style={{ color: '#8b949e', fontSize: 12 }}>窗宽 WW:</span>
            <input
              type="number"
              value={windowWidth}
              onChange={(e) => setWindowWidth(Number(e.target.value))}
              style={{
                width: 70,
                background: '#0d1117',
                color: '#e6edf3',
                border: '1px solid #30363d',
                borderRadius: 3,
                padding: '3px 6px',
                fontSize: 12,
              }}
            />
          </div>
          <div
            style={{
              display: 'flex',
              gap: 4,
            }}
          >
            {[
              { label: '肺', wc: -600, ww: 1500 },
              { label: '骨', wc: 500, ww: 2000 },
              { label: '脑', wc: 40, ww: 80 },
              { label: '纵隔', wc: 50, ww: 400 },
            ].map((p) => (
              <button
                key={p.label}
                onClick={() => {
                  setWindowCenter(p.wc);
                  setWindowWidth(p.ww);
                }}
                style={{
                  background: '#21262d',
                  color: '#e6edf3',
                  border: '1px solid #30363d',
                  padding: '3px 8px',
                  borderRadius: 3,
                  cursor: 'pointer',
                  fontSize: 11,
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div
          style={{
            padding: '8px 16px',
            background: '#f8514920',
            color: '#f85149',
            borderBottom: '1px solid #f8514950',
            fontSize: 13,
          }}
        >
          错误: {error}
        </div>
      )}

      <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
        {loading && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(13,17,23,0.85)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 100,
            }}
          >
            <div style={{ color: '#58a6ff', fontSize: 18 }}>正在加载体积数据...</div>
          </div>
        )}

        {!volume && !loading && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#484f58',
              fontSize: 16,
            }}
          >
            选择检查和序列以加载数据
          </div>
        )}

        {viewMode === 'mpr' && volume && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gridTemplateRows: '1fr 1fr',
              gap: 2,
              width: '100%',
              height: '100%',
              background: '#010409',
              padding: 2,
            }}
          >
            {planes.map((p) => (
              <div key={p} style={{ border: '1px solid #30363d' }}>
                <MprViewer
                  volume={volume}
                  plane={p}
                  windowCenter={windowCenter}
                  windowWidth={windowWidth}
                />
              </div>
            ))}
            <div style={{ border: '1px solid #30363d' }}>
              <MprViewer
                volume={volume}
                plane={'axial'}
                windowCenter={windowCenter}
                windowWidth={windowWidth}
                show3D={true}
              />
            </div>
          </div>
        )}

        {viewMode === 'slice2d' && volume && (
          <div style={{ width: '100%', height: '100%', position: 'relative' }}>
            <CornerstoneViewer
              volume={volume}
              currentSlice={currentSlice}
              onSliceChange={setCurrentSlice}
              windowCenter={windowCenter}
              windowWidth={windowWidth}
            />
            <div
              style={{
                position: 'absolute',
                bottom: 20,
                left: '50%',
                transform: 'translateX(-50%)',
                width: '60%',
              }}
            >
              <input
                type="range"
                min={0}
                max={volume.info.depth - 1}
                value={currentSlice}
                onChange={(e) => setCurrentSlice(Number(e.target.value))}
                style={{ width: '100%' }}
              />
            </div>
            <div
              style={{
                display: 'flex',
                gap: 4,
                position: 'absolute',
                top: 10,
                right: 10,
              }}
            >
              {planes.map((p) => (
                <button
                  key={p}
                  onClick={() => setCurrentPlane(p)}
                  style={{
                    background: currentPlane === p ? '#1f6feb' : '#21262d',
                    color: '#fff',
                    border: '1px solid #30363d',
                    padding: '4px 10px',
                    borderRadius: 4,
                    cursor: 'pointer',
                    fontSize: 11,
                  }}
                >
                  {p === 'axial' ? '横' : p === 'sagittal' ? '矢' : '冠'}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default App;
