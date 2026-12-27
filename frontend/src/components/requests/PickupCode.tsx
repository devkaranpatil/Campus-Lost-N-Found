import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/** The student's proof at the desk: a short code plus a QR code of it. */
const PickupCode = ({ code, tag, locked }: { code: string; tag: number; locked: boolean }) => {
  const [qr, setQr] = useState('');

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(code, { margin: 1, width: 224 })
      .then((url) => { if (!cancelled) setQr(url); })
      .catch(() => setQr(''));
    return () => { cancelled = true; };
  }, [code]);

  if (locked) {
    return <p className="app-error" role="alert">This code was locked after too many wrong tries. The college will give you a new one, and it will appear here.</p>;
  }
  return (
    <div className="flex flex-wrap items-center gap-5 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
      {qr && <img src={qr} alt={`QR code for pickup code ${code}`} width={132} height={132} className="rounded-md bg-white p-1" />}
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Pickup code</p>
        <p className="mt-1 font-mono text-3xl font-semibold tracking-[0.25em] text-emerald-950" data-testid="pickup-code">{code}</p>
        <p className="mt-2 text-sm text-emerald-800">Item tag <strong>{tag}</strong>. Show this only to the guard, with your college ID. Don't send it to anyone.</p>
      </div>
    </div>
  );
};

export default PickupCode;
