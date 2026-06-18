import { VolumeResponse, Study, Series } from '../types/dicom';

const API_BASE = '/api/dicom';

export async function getStudies(): Promise<Study[]> {
  const res = await fetch(`${API_BASE}/studies`);
  if (!res.ok) throw new Error(`Failed to fetch studies: ${res.status}`);
  return res.json();
}

export async function getSeries(studyUID: string): Promise<Series[]> {
  const res = await fetch(`${API_BASE}/studies/${encodeURIComponent(studyUID)}/series`);
  if (!res.ok) throw new Error(`Failed to fetch series: ${res.status}`);
  return res.json();
}

export async function getVolume(
  studyUID: string,
  seriesUID: string,
): Promise<VolumeResponse> {
  const url = `${API_BASE}/studies/${encodeURIComponent(studyUID)}/series/${encodeURIComponent(seriesUID)}/volume`;
  const res = await fetch(url);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to fetch volume: ${res.status} ${text}`);
  }
  return res.json();
}

export async function getInstance(
  studyUID: string,
  seriesUID: string,
  instanceUID: string,
): Promise<{ buffer: ArrayBuffer; pixelInfo: any }> {
  const url = `${API_BASE}/studies/${encodeURIComponent(studyUID)}/series/${encodeURIComponent(seriesUID)}/instances/${encodeURIComponent(instanceUID)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch instance: ${res.status}`);
  const buffer = await res.arrayBuffer();
  const pixelInfoHeader = res.headers.get('X-Pixel-Info');
  const pixelInfo = pixelInfoHeader ? JSON.parse(pixelInfoHeader) : null;
  return { buffer, pixelInfo };
}
