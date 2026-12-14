import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  label: string;
}

export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size = 148,
  label,
}) => {
  const [svgMarkup, setSvgMarkup] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toString(value, {
      type: 'svg',
      margin: 1,
      width: size,
      color: {
        dark: '#102230',
        light: '#F6F1E3',
      },
    })
      .then((svg) => {
        if (active) setSvgMarkup(svg);
      })
      .catch(() => {
        if (active) setSvgMarkup('');
      });

    return () => {
      active = false;
    };
  }, [value, size]);

  if (!svgMarkup) {
    return (
      <div
        style={{
          width: size,
          height: size,
          borderRadius: 8,
          border: '1.5px dashed #B5A585',
          display: 'grid',
          placeItems: 'center',
          fontSize: 12,
          color: '#334E63',
        }}
      >
        Generating QR…
      </div>
    );
  }

  return (
    <div
      role="img"
      aria-label={label}
      style={{
        width: size,
        height: size,
        borderRadius: 8,
        overflow: 'hidden',
        border: '2px solid #102230',
        background: '#F6F1E3',
      }}
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
    />
  );
};
