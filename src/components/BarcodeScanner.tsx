import { useState, useRef, useEffect, useCallback } from 'react';
import jsQR from 'jsqr';
import './BarcodeScanner.css';

type ScannerStatus = 'idle' | 'loading' | 'scanning' | 'success' | 'error';

interface ScanResult {
  data: string;
  timestamp: number;
}

export default function BarcodeScanner() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number>(0);

  const [status, setStatus] = useState<ScannerStatus>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [result, setResult] = useState<ScanResult | null>(null);
  const [history, setHistory] = useState<ScanResult[]>([]);
  const [continuous, setContinuous] = useState(false);
  const [copied, setCopied] = useState(false);

  const continuousRef = useRef(continuous);
  continuousRef.current = continuous;

  const stopCamera = useCallback(() => {
    cancelAnimationFrame(animFrameRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const scanFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState !== video.HAVE_ENOUGH_DATA) {
      animFrameRef.current = requestAnimationFrame(scanFrame);
      return;
    }

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const code = jsQR(imageData.data, imageData.width, imageData.height, {
      inversionAttempts: 'dontInvert',
    });

    if (code?.data) {
      const scanResult: ScanResult = { data: code.data, timestamp: Date.now() };
      setResult(scanResult);
      setHistory((prev) => [scanResult, ...prev].slice(0, 50));

      if (continuousRef.current) {
        setStatus('scanning');
        // 连续模式：短暂暂停后继续扫描，避免重复读取同一个码
        setTimeout(() => {
          animFrameRef.current = requestAnimationFrame(scanFrame);
        }, 1500);
        return;
      } else {
        setStatus('success');
        stopCamera();
        return;
      }
    }

    animFrameRef.current = requestAnimationFrame(scanFrame);
  }, [stopCamera]);

  const startCamera = useCallback(async () => {
    setStatus('loading');
    setErrorMessage('');
    setResult(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('error');
      setErrorMessage('当前浏览器不支持摄像头访问，请使用现代浏览器（Chrome、Firefox、Safari）。');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      });

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setStatus('scanning');
        animFrameRef.current = requestAnimationFrame(scanFrame);
      }
    } catch (err) {
      setStatus('error');
      if (err instanceof DOMException) {
        switch (err.name) {
          case 'NotAllowedError':
            setErrorMessage('摄像头权限被拒绝。请在浏览器设置中允许访问摄像头后重试。');
            break;
          case 'NotFoundError':
            setErrorMessage('未检测到摄像头设备。请确认设备已连接。');
            break;
          case 'NotReadableError':
            setErrorMessage('摄像头被其他应用占用，请关闭其他使用摄像头的程序后重试。');
            break;
          case 'OverconstrainedError':
            setErrorMessage('摄像头不满足要求的参数配置。');
            break;
          default:
            setErrorMessage(`摄像头启动失败：${err.message}`);
        }
      } else {
        setErrorMessage('摄像头启动时发生未知错误，请重试。');
      }
    }
  }, [scanFrame]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleRescan = () => {
    setResult(null);
    startCamera();
  };

  return (
    <div className="scanner-container">
      <h2 className="scanner-title">二维码扫描器</h2>

      {/* 控制栏 */}
      <div className="scanner-controls">
        <label className="scanner-toggle">
          <input
            type="checkbox"
            checked={continuous}
            onChange={(e) => setContinuous(e.target.checked)}
            disabled={status === 'scanning'}
          />
          <span>连续扫描模式</span>
        </label>

        {status === 'idle' && (
          <button className="btn btn-primary" onClick={startCamera}>
            开始扫描
          </button>
        )}
        {status === 'scanning' && (
          <button className="btn btn-danger" onClick={() => { stopCamera(); setStatus('idle'); }}>
            停止扫描
          </button>
        )}
        {(status === 'success' || status === 'error') && (
          <button className="btn btn-primary" onClick={handleRescan}>
            重新扫描
          </button>
        )}
      </div>

      {/* 视频预览区 */}
      <div className="scanner-viewport">
        {status === 'loading' && (
          <div className="scanner-overlay">
            <div className="spinner" />
            <p>正在启动摄像头...</p>
          </div>
        )}

        {status === 'error' && (
          <div className="scanner-overlay scanner-error">
            <div className="error-icon">!</div>
            <p>{errorMessage}</p>
          </div>
        )}

        {status === 'idle' && (
          <div className="scanner-overlay scanner-idle">
            <p>点击「开始扫描」启动摄像头</p>
          </div>
        )}

        <video ref={videoRef} className="scanner-video" playsInline muted />
        <canvas ref={canvasRef} className="scanner-canvas" />

        {status === 'scanning' && (
          <div className="scanner-crosshair">
            <div className="crosshair-corner tl" />
            <div className="crosshair-corner tr" />
            <div className="crosshair-corner bl" />
            <div className="crosshair-corner br" />
            <p className="scanning-hint">将二维码对准框内</p>
          </div>
        )}
      </div>

      {/* 扫描结果 */}
      {result && (
        <div className="scanner-result">
          <h3>扫描结果</h3>
          <div className="result-content">
            <span className="result-text">{result.data}</span>
            <button
              className="btn btn-copy"
              onClick={() => handleCopy(result.data)}
            >
              {copied ? '已复制' : '复制'}
            </button>
          </div>
          {/^https?:\/\//i.test(result.data) && (
            <a
              className="result-link"
              href={result.data}
              target="_blank"
              rel="noopener noreferrer"
            >
              打开链接
            </a>
          )}
        </div>
      )}

      {/* 扫描历史 */}
      {history.length > 1 && (
        <div className="scanner-history">
          <h3>扫描历史</h3>
          <ul>
            {history.map((item) => (
              <li key={item.timestamp}>
                <span className="history-text">{item.data}</span>
                <button
                  className="btn btn-copy-sm"
                  onClick={() => handleCopy(item.data)}
                >
                  复制
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
