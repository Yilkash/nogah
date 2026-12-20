'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeBoxProps {
  value: string;
  size?: number;
  label?: string;
}

export function QrCodeBox({ value, size = 188, label }: QrCodeBoxProps) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 2,
      color: { dark: '#141722', light: '#ffffff' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  return (
    <div className="dusk-well-card inline-flex flex-col items-center gap-2.5 p-4">
      {dataUrl ? (
        <img
          src={dataUrl}
          alt={label || 'Stellar payment QR code'}
          width={size}
          height={size}
          className="block rounded-lg"
        />
      ) : (
        <div
          style={{
            width: size,
            height: size,
            background: 'var(--color-well-2)',
            color: 'var(--color-well-muted)',
          }}
          className="flex items-center justify-center rounded-lg text-xs"
        >
          Generating QR…
        </div>
      )}
      {label ? (
        <span className="text-xs font-medium" style={{ color: 'var(--color-well-muted)' }}>
          {label}
        </span>
      ) : null}
    </div>
  );
}
