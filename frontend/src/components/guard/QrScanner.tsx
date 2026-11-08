import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import Button from '../common/Button';

interface QrScannerProps {
  onCode: (code: string) => void;
  onClose: () => void;
}

/** Reads a pickup QR code from the device camera (jsQR on video frames, so it works in every browser). */
const QrScanner = ({ onCode, onClose }: QrScannerProps) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let stream: MediaStream | null = null;
    let frame = 0;
    let stopped = false;

    const scan = () => {
      if (stopped) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (context) {
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          const image = context.getImageData(0, 0, canvas.width, canvas.height);
          const result = jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' });
          const code = result?.data.trim().toUpperCase();
          if (code && /^[A-Z0-9]{6}$/.test(code)) {
            onCode(code);
            return;
          }
        }
      }
      frame = requestAnimationFrame(scan);
    };

    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: 'environment' } })
      .then((media) => {
        if (stopped) {
          media.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = media;
        if (videoRef.current) {
          videoRef.current.srcObject = media;
          void videoRef.current.play();
        }
        frame = requestAnimationFrame(scan);
      })
      .catch(() => setError('Camera unavailable - allow camera access or type the code instead.'));
    if (!navigator.mediaDevices) setError('This browser cannot use the camera here (it needs HTTPS or localhost).');

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [onCode]);

  return (
    <div className="mt-4 rounded-lg border border-slate-300 bg-slate-950 p-3">
      {error ? (
        <p className="p-4 text-sm text-amber-200">{error}</p>
      ) : (
        <video ref={videoRef} muted playsInline className="aspect-video w-full rounded-md object-cover" aria-label="Camera preview for QR scanning" />
      )}
      <canvas ref={canvasRef} className="hidden" />
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-xs text-slate-300">Point the camera at the student's pickup QR code.</p>
        <Button type="button" variant="secondary" onClick={onClose}>Stop scanning</Button>
      </div>
    </div>
  );
};

export default QrScanner;
