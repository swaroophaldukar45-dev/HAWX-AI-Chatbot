import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, RefreshCw, RotateCcw, Trash2, X } from 'lucide-react';
import '../common/Modal.css';
import './CameraModal.css';

interface CameraModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCaptureFile: (file: File) => void;
}

export const CameraModal: React.FC<CameraModalProps> = ({
  isOpen,
  onClose,
  onCaptureFile,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [capturedDataUrl, setCapturedDataUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode: 'user' | 'environment') => {
      stopStream();
      setErrorMsg(null);
      setIsStarting(true);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setIsStarting(false);
        setErrorMsg(
          'Camera capture is not supported in this browser or requires a secure HTTPS/localhost context.'
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: mode } },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setErrorMsg(
            'Camera permission was denied. Please grant camera access in your browser settings and retry.'
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setErrorMsg('No camera device was detected on this device.');
        } else {
          setErrorMsg('Unable to access the camera. Check that no other app is using it.');
        }
      } finally {
        setIsStarting(false);
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (!isOpen) {
      stopStream();
      setCapturedDataUrl(null);
      setErrorMsg(null);
      return;
    }
    if (!capturedDataUrl) {
      startCamera(facingMode);
    }
    return () => {
      stopStream();
    };
  }, [isOpen, facingMode, capturedDataUrl, startCamera, stopStream]);

  if (!isOpen) return null;

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    setCapturedDataUrl(dataUrl);
    stopStream();
  };

  const handleRetake = () => {
    setCapturedDataUrl(null);
  };

  const handleRemove = () => {
    setCapturedDataUrl(null);
    onClose();
  };

  const handleAttachPhoto = async () => {
    if (!capturedDataUrl) return;
    const res = await fetch(capturedDataUrl);
    const blob = await res.blob();
    const file = new File([blob], `hawx-camera-${Date.now()}.jpg`, { type: 'image/jpeg' });
    onCaptureFile(file);
    onClose();
  };

  return (
    <div className="hawx-modal-overlay" onClick={onClose}>
      <div className="hawx-modal-card lg" onClick={(e) => e.stopPropagation()}>
        <div className="hawx-modal-header">
          <h3 className="hawx-modal-title">
            <Camera size={18} />
            <span>HAWX Camera Capture</span>
          </h3>
          <button type="button" className="hawx-modal-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="hawx-modal-body">
          <input
            ref={nativeCameraInputRef}
            type="file"
            accept="image/*"
            capture={facingMode}
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onCaptureFile(file);
                e.target.value = '';
                onClose();
              }
            }}
          />
          {errorMsg ? (
            <div className="hawx-camera-error">
              <p>{errorMsg}</p>
              <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'center', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="hawx-btn-secondary"
                  onClick={() => startCamera(facingMode)}
                >
                  Retry Camera
                </button>
                <button
                  type="button"
                  className="hawx-btn-primary"
                  onClick={() => nativeCameraInputRef.current?.click()}
                >
                  Open Phone Camera
                </button>
              </div>
            </div>
          ) : (
            <div className="hawx-camera-viewport">
              {capturedDataUrl ? (
                <img src={capturedDataUrl} alt="Captured preview" className="hawx-camera-media" />
              ) : (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="hawx-camera-media"
                />
              )}
              {isStarting && <div className="hawx-camera-loading">Starting camera...</div>}
            </div>
          )}
        </div>

        <div className="hawx-modal-footer hawx-camera-footer">
          {!capturedDataUrl ? (
            <>
              <button
                type="button"
                className="hawx-btn-secondary"
                onClick={() => setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))}
                title="Switch front/rear camera"
              >
                <RefreshCw size={15} style={{ marginRight: 6, verticalAlign: 'text-bottom' }} />
                Switch Camera ({facingMode === 'user' ? 'Front' : 'Rear'})
              </button>
              <button
                type="button"
                className="hawx-btn-primary"
                onClick={handleCapture}
                disabled={Boolean(errorMsg) || isStarting}
              >
                <Camera size={15} style={{ marginRight: 6, verticalAlign: 'text-bottom' }} />
                Capture Photo
              </button>
            </>
          ) : (
            <>
              <button type="button" className="hawx-btn-secondary" onClick={handleRemove}>
                <Trash2 size={15} style={{ marginRight: 6, verticalAlign: 'text-bottom' }} />
                Discard
              </button>
              <button type="button" className="hawx-btn-secondary" onClick={handleRetake}>
                <RotateCcw size={15} style={{ marginRight: 6, verticalAlign: 'text-bottom' }} />
                Retake
              </button>
              <button type="button" className="hawx-btn-primary" onClick={handleAttachPhoto}>
                <Check size={15} style={{ marginRight: 6, verticalAlign: 'text-bottom' }} />
                Attach to Chat
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
