import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  DeviceMobileCamera,
  Printer,
  QrCode,
  RadioButton,
  X,
} from '@phosphor-icons/react';
import { useFarmSync } from '../context/farmSyncShared';
import type {
  ActivityLogItem,
  CropBatch,
  Farm,
  FarmPlot,
} from '../types/farm';
import {
  buildPlotQuickLogUrl,
  computeBatchMetrics,
  formatShortDate,
} from '../utils/cropCalculator';
import { QrCodeSvg } from './QrCodeSvg';

interface QrLabelsAndCrewViewProps {
  farm: Farm;
  plots: FarmPlot[];
  batchesById: Map<string, CropBatch>;
  activityLogs: ActivityLogItem[];
  onSimulateQrScan: (plotId: string) => void;
}

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue: string }>>;
}

export const QrLabelsAndCrewView: React.FC<QrLabelsAndCrewViewProps> = ({
  farm,
  plots,
  batchesById,
  activityLogs,
  onSimulateQrScan,
}) => {
  const { snapshot, setActiveFarmId, pushToast, language, t } = useFarmSync();
  const isId = language === 'id';

  const [scannerOpen, setScannerOpen] = useState(false);
  const [fastCode, setFastCode] = useState('');
  const [camStatus, setCamStatus] = useState('');
  const [camActive, setCamActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopStreamTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
  }, []);

  const closeScanner = useCallback(() => {
    stopStreamTracks();
    setCamActive(false);
    setCamStatus('');
    setScannerOpen(false);
  }, [stopStreamTracks]);

  const resolveCodeToPlot = useCallback(
    (raw: string): FarmPlot | null => {
      const txt = raw.trim();
      if (!txt) return null;
      if (txt.includes('plot=')) {
        const m = txt.match(/plot=([^&]+)/);
        if (m) {
          const decoded = decodeURIComponent(m[1]);
          const byId = snapshot.plots.find((p) => p.id === decoded);
          if (byId) return byId;
        }
      }
      const low = txt.toLowerCase();
      return (
        plots.find(
          (p) =>
            p.id.toLowerCase() === low ||
            p.code.toLowerCase() === low ||
            p.code.toLowerCase().endsWith(` ${low}`)
        ) ??
        snapshot.plots.find(
          (p) =>
            p.id.toLowerCase() === low ||
            p.code.toLowerCase() === low ||
            p.code.toLowerCase().endsWith(` ${low}`)
        ) ??
        null
      );
    },
    [plots, snapshot.plots]
  );

  const jumpToPlot = useCallback(
    (plot: FarmPlot) => {
      closeScanner();
      setFastCode('');
      if (plot.farmId !== farm.id) {
        setActiveFarmId(plot.farmId);
      }
      onSimulateQrScan(plot.id);
      pushToast(`✓ QR ${plot.code}`, 'seafoam');
    },
    [closeScanner, farm.id, onSimulateQrScan, pushToast, setActiveFarmId]
  );

  useEffect(() => {
    if (!scannerOpen) {
      stopStreamTracks();
      return;
    }
    let cancelled = false;
    let timerId: number | null = null;

    if (!navigator.mediaDevices?.getUserMedia) {
      return () => {
        cancelled = true;
        stopStreamTracks();
      };
    }

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' } })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
        setCamActive(true);
        const DetectorCtor = (
          window as unknown as {
            BarcodeDetector?: new (opts: {
              formats: string[];
            }) => BarcodeDetectorLike;
          }
        ).BarcodeDetector;

        if (DetectorCtor && videoRef.current) {
          const detector = new DetectorCtor({ formats: ['qr_code'] });
          timerId = window.setInterval(() => {
            if (!videoRef.current) return;
            void detector
              .detect(videoRef.current)
              .then((codes) => {
                if (codes && codes.length > 0) {
                  const found = resolveCodeToPlot(codes[0].rawValue);
                  if (found) jumpToPlot(found);
                }
              })
              .catch(() => {});
          }, 400);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCamStatus(
            isId
              ? 'Izin kamera tidak aktif — ketik kode petak (cth: A1) atau pilih cepat di bawah.'
              : 'Camera permission unavailable — enter plot code (e.g. A1) or tap a plot below.'
          );
        }
      });

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearInterval(timerId);
      stopStreamTracks();
    };
  }, [scannerOpen, isId, jumpToPlot, resolveCodeToPlot, stopStreamTracks]);

  const fallbackCamMessage =
    camStatus ||
    (!navigator.mediaDevices?.getUserMedia
      ? isId
        ? 'Kamera tidak tersedia — ketik kode petak (cth: A1) di bawah.'
        : 'Camera unavailable — type a plot code (e.g. A1) below.'
      : isId
        ? 'Memulai kamera QR… atau ketik kode petak di bawah.'
        : 'Starting QR camera… or enter plot code below.');

  const handleFastCodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const matched = resolveCodeToPlot(fastCode);
    if (matched) {
      jumpToPlot(matched);
    } else {
      pushToast(
        isId ? '⚠️ Kode petak tidak ditemukan' : '⚠️ Plot code not found',
        'amber'
      );
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="section-toolbar no-print" style={{ marginBottom: 0 }}>
        <div>
          <h2 className="panel-heading">{t('qrPageTitle')}</h2>
          <p className="panel-subcopy">{t('qrPageSub')}</p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            id="btn-open-qr-scanner"
            type="button"
            className="btn-tactile seafoam"
            onClick={() => setScannerOpen(true)}
          >
            <Camera size={18} weight="bold" aria-hidden="true" />
            <span>{t('qrScannerBtn')}</span>
          </button>

          <button
            id="btn-print-qr-sheet"
            type="button"
            className="btn-tactile parchment"
            onClick={() => window.print()}
          >
            <Printer size={18} weight="bold" aria-hidden="true" />
            <span>
              {t('qrPrintAllBtn')} ({farm.code})
            </span>
          </button>
        </div>
      </div>

      {scannerOpen && (
        <div
          id="qr-scanner-modal"
          className="modal-scrim"
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-scanner-title"
          onClick={closeScanner}
        >
          <div
            className="parchment-card modal-dialog"
            style={{ maxWidth: 480 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2
                id="qr-scanner-title"
                style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.1rem' }}
              >
                📷 {t('qrScannerTitle')}
              </h2>
              <button
                type="button"
                className="btn-compact"
                aria-label="Close QR scanner"
                onClick={closeScanner}
              >
                <X size={16} weight="bold" aria-hidden="true" />
              </button>
            </div>

            <div className="qr-video-box" style={{ marginBottom: 14 }}>
              <video
                ref={videoRef}
                playsInline
                muted
                style={{ display: camActive ? 'block' : 'none' }}
              />
              {!camActive && <div>{fallbackCamMessage}</div>}
            </div>

            <form
              id="qr-fast-form"
              onSubmit={handleFastCodeSubmit}
              style={{ display: 'flex', gap: 8, marginBottom: 14 }}
            >
              <input
                id="qr-code-input"
                className="form-input"
                style={{ flex: 1 }}
                value={fastCode}
                onChange={(e) => setFastCode(e.target.value)}
                placeholder={t('qrFastPlaceholder')}
                required
              />
              <button type="submit" className="btn-tactile seafoam">
                {t('qrGoBtn')}
              </button>
            </form>

            <div className="bulk-chip-grid">
              {plots.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="bulk-chip"
                  onClick={() => jumpToPlot(p)}
                >
                  {p.code}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="qr-sheet-grid">
        {plots.map((plot) => {
          const batch = plot.activeBatchId
            ? batchesById.get(plot.activeBatchId)
            : undefined;
          const metrics = batch ? computeBatchMetrics(batch) : null;
          const qrUrl = buildPlotQuickLogUrl(farm.id, plot.id);

          return (
            <article
              key={plot.id}
              className="parchment-card qr-label-card"
            >
              <div
                style={{
                  width: '100%',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span className="plot-code-tag">{plot.code}</span>
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    color: 'var(--ink-secondary)',
                  }}
                >
                  {farm.code}
                </span>
              </div>

              <QrCodeSvg
                value={qrUrl}
                size={138}
                label={`QR Code routing to ${farm.name} ${plot.code} quick log`}
              />

              <div>
                <div
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 700,
                    fontSize: '0.98rem',
                  }}
                >
                  {batch ? batch.cropName : t('gridFallowBed')}
                </div>
                <div
                  style={{
                    fontSize: '0.78rem',
                    color: 'var(--ink-secondary)',
                  }}
                >
                  {batch
                    ? `${batch.variety} · ${batch.batchCode}`
                    : `${plot.soilType} (${plot.sizeSqm} m²)`}
                </div>
                {metrics && (
                  <div
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.72rem',
                      marginTop: 3,
                      color: 'var(--ink-dark)',
                      fontWeight: 700,
                    }}
                  >
                    {isId ? 'Est. Panen:' : 'Est. Harvest:'}{' '}
                    {formatShortDate(metrics.estimatedHarvestDate, language)}
                  </div>
                )}
              </div>

              <button
                type="button"
                className="btn-compact no-print"
                style={{
                  width: '100%',
                  justifyContent: 'center',
                  background: 'var(--badge-seafoam-bg)',
                  borderColor: 'var(--accent-seafoam)',
                }}
                onClick={() => onSimulateQrScan(plot.id)}
              >
                <DeviceMobileCamera size={15} weight="bold" aria-hidden="true" />
                <span>{t('qrOpenScanPad')}</span>
              </button>
            </article>
          );
        })}
      </div>

      {/* Real-Time Multi-User Crew Activity Feed */}
      <section
        className="ocean-panel-card no-print"
        style={{ padding: 20 }}
        aria-label={t('qrFeedTitle')}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 14,
          }}
        >
          <RadioButton
            size={20}
            weight="fill"
            color="var(--accent-seafoam)"
            aria-hidden="true"
          />
          <h3 className="panel-heading" style={{ fontSize: '1.05rem' }}>
            {t('qrFeedTitle')} ({farm.name})
          </h3>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {activityLogs.length === 0 ? (
            <div style={{ color: 'var(--text-on-ocean-muted)', fontSize: '0.86rem' }}>
              {isId
                ? 'Belum ada aktivitas lapangan untuk kebun ini.'
                : 'No field logs recorded for this sector yet.'}
            </div>
          ) : (
            activityLogs.slice(0, 15).map((item) => (
              <div
                key={item.id}
                style={{
                  padding: '10px 14px',
                  borderRadius: 10,
                  background: 'rgba(11, 29, 44, 0.65)',
                  border: '1px solid var(--border-slate)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span
                    className="operator-avatar"
                    style={{ backgroundColor: item.operatorColor }}
                    aria-hidden="true"
                  >
                    {item.operatorName
                      .split(' ')
                      .map((w) => w[0])
                      .join('')
                      .slice(0, 2)}
                  </span>
                  <div>
                    <div style={{ fontSize: '0.88rem' }}>
                      <strong>{item.operatorName}</strong> — {item.message}
                    </div>
                    <div
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.72rem',
                        color: 'var(--text-on-ocean-muted)',
                      }}
                    >
                      {new Date(item.createdAt).toLocaleTimeString(
                        isId ? 'id-ID' : 'en-US',
                        {
                          hour: '2-digit',
                          minute: '2-digit',
                        }
                      )}
                      {item.plotCode ? ` · ${item.plotCode}` : ''}
                    </div>
                  </div>
                </div>

                {item.plotCode && (
                  <span className="status-badge ink">
                    <QrCode size={12} weight="bold" aria-hidden="true" />
                    {item.plotCode}
                  </span>
                )}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
