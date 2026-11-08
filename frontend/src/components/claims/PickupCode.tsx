import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface PickupCodeProps {
  code: string;
  atDesk: boolean;
}

/** The claimant's handover proof: a short code plus a QR code of it. */
const PickupCode = ({ code, atDesk }: PickupCodeProps) => {
  const [qr, setQr] = useState('');

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(code, { margin: 1, width: 168 })
      .then((url) => {
        if (!cancelled) setQr(url);
      })
      .catch(() => setQr(''));
    return () => {
      cancelled = true;
    };
  }, [code]);

  return (
    <div className="mt-5 flex flex-wrap items-center gap-5 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
      {qr && <img src={qr} alt={`QR code for pickup code ${code}`} width={112} height={112} className="rounded-md bg-white p-1" />}
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Pickup code</p>
        <p className="mt-1 font-mono text-3xl font-semibold tracking-[0.3em] text-emerald-950">{code}</p>
        <p className="mt-2 max-w-sm text-sm text-emerald-800">
          {atDesk
            ? 'The item is at the guard desk. Show this code and your college ID to collect it.'
            : 'Show this code to the person returning your item. They enter it to confirm the handover.'}
        </p>
      </div>
    </div>
  );
};

export default PickupCode;
