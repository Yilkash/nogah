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
      color: { dark: '#111315', light: '#ffffff' },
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
    <div className="inline-flex flex-col items-center gap-2 rounded-xl border border-[#e6e4de] bg-white p-3">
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
          style={{ width: size, height: size }}
          className="flex items-center justify-center rounded-lg bg-[#f4f3ee] text-xs text-[#5b626b]"
        >
          Generating QR…
        </div>
      )}
      {label ? <span className="text-xs font-medium text-[#4a5159]">{label}</span> : null}
    </div>
  );
}
