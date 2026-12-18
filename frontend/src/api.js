import axios from 'axios';
import { refreshCognitoToken } from './auth';

export const isAwsMode = import.meta.env.VITE_APP_MODE === 'aws';
const api = axios.create({ baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api' });
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('blanket_run_token');
  // Local mode sends the demo token; AWS mode sends the Cognito ID token.
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
export const request = async (method, path, data, retried = false) => {
  try { return (await api({ method, url: path, data })).data; }
  catch (err) {
    if (err.response?.status === 401 && isAwsMode && !retried) {
      const fresh = await refreshCognitoToken();
      if (fresh) { localStorage.setItem('blanket_run_token', fresh); return request(method, path, data, true); }
    } throw new Error(err.response?.data?.message || (err.code === 'ERR_NETWORK' ? 'Cannot reach the server. Is the backend running?' : err.message) || 'Request failed'); }
};

// Shrinks a photo to <=800px JPEG so it stays small.
function shrink(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, 800 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not process that image.'))), 'image/jpeg', 0.8);
    };
    img.onerror = () => reject(new Error('That file is not a readable image.'));
    img.src = url;
  });
}
const toDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });

/** Returns a value to store as photoUrl / proofPhoto: a data URL locally, an `s3:` key on AWS. */
export async function uploadPhoto(file, kind) {
  const blob = await shrink(file);
  if (!isAwsMode) return toDataUrl(blob);
  const { uploadUrl, photoUrl } = await request('post', '/uploads/presign', { kind, contentType: 'image/jpeg' });
  const put = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: blob });
  if (!put.ok) throw new Error('Photo upload failed. Please try again.');
  return photoUrl;
}
