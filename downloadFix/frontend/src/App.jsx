import React, { useState, useEffect, useRef } from 'react';
import { Download, File as FileIcon, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { downloadZip } from 'client-zip';

function App() {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [downloadState, setDownloadState] = useState({
    active: false,
    progress: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    status: 'idle', // idle, downloading, success, error
  });

  const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000';

  useEffect(() => {
    fetchFiles();
  }, []);

  const fetchFiles = async () => {
    try {
      setLoading(true);
      const res = await fetch(`${API_BASE}/api/files`);
      if (!res.ok) throw new Error('Failed to fetch file list');
      const data = await res.json();
      setFiles(data);
    } catch (err) {
      console.error(err);
      setError('Could not load files from the server. Ensure backend is running.');
    } finally {
      setLoading(false);
    }
  };

  const formatBytes = (bytes) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  // Async generator to lazily fetch files for client-zip
  async function* getFileGenerators() {
    for (const file of files) {
      const response = await fetch(`${API_BASE}${file.url}`);
      yield {
        name: file.fileName,
        input: response, // client-zip will handle the Response stream
      };
    }
  }

  const handleDownload = async () => {
    if (files.length === 0) return;

    const totalBytes = files.reduce((acc, file) => acc + file.fileSize, 0);

    setDownloadState({
      active: true,
      progress: 0,
      downloadedBytes: 0,
      totalBytes,
      status: 'downloading'
    });

    try {
      // Prompt user for save location
      const fileHandle = await window.showSaveFilePicker({
        suggestedName: 'archive.zip',
        types: [{
          description: 'ZIP Archive',
          accept: { 'application/zip': ['.zip'] },
        }],
      });

      const fileWritableStream = await fileHandle.createWritable();

      // Get readable stream of the generated zip from client-zip
      const zipReadableStream = downloadZip(getFileGenerators()).body;

      let downloaded = 0;

      // Create a transform stream to track progress
      const progressTransformStream = new TransformStream({
        transform(chunk, controller) {
          downloaded += chunk.length;
          
          setDownloadState(prev => {
             // In Chrome, zip size is slightly larger than total file sizes due to headers
             // We cap progress at 99% until fully done to avoid confusing UI, or we can just estimate
             const estimatedTotal = totalBytes * 1.01; 
             const calculatedProgress = Math.min((downloaded / estimatedTotal) * 100, 99.9);
             return {
                ...prev,
                downloadedBytes: downloaded,
                progress: calculatedProgress
             };
          });

          controller.enqueue(chunk);
        }
      });

      // Pipe through progress tracker and directly to disk
      await zipReadableStream
        .pipeThrough(progressTransformStream)
        .pipeTo(fileWritableStream);

      setDownloadState(prev => ({ ...prev, status: 'success', progress: 100 }));
      
      setTimeout(() => {
        setDownloadState(prev => ({ ...prev, active: false }));
      }, 3000);

    } catch (err) {
      console.error(err);
      if (err.name !== 'AbortError') { // Ignore user cancelation
        setDownloadState(prev => ({ ...prev, status: 'error' }));
        setTimeout(() => setDownloadState(prev => ({ ...prev, active: false })), 5000);
      } else {
        setDownloadState(prev => ({ ...prev, active: false }));
      }
    }
  };

  return (
    <div className="app-container">
      <header>
        <h1>Cloud Archive</h1>
        <p className="subtitle">Memory-efficient S3 file bundler</p>
      </header>

      <main className="glass-panel">
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '3rem', color: 'var(--accent)' }}>
            <Loader2 className="animate-spin" size={48} />
          </div>
        ) : error ? (
          <div style={{ color: 'var(--danger)', textAlign: 'center', padding: '2rem' }}>
            <AlertCircle size={48} style={{ margin: '0 auto 1rem' }} />
            <p>{error}</p>
          </div>
        ) : (
          <>
            <ul className="files-list">
              {files.map((file, idx) => (
                <li key={idx} className="file-item">
                  <div className="file-info">
                    <FileIcon className="file-icon" size={24} />
                    <div>
                      <div className="file-name">{file.fileName}</div>
                      <div className="file-size">{formatBytes(file.fileSize)}</div>
                    </div>
                  </div>
                </li>
              ))}
              {files.length === 0 && (
                <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                  No files found in the bucket.
                </div>
              )}
            </ul>

            <button 
              className="btn-primary"
              onClick={handleDownload}
              disabled={files.length === 0 || downloadState.status === 'downloading'}
            >
              <Download size={20} />
              {downloadState.status === 'downloading' ? 'Downloading...' : 'Download Archive (.zip)'}
            </button>
          </>
        )}
      </main>

      {/* Snackbar Progress UI */}
      <div className={`snackbar-container ${downloadState.active ? 'visible' : ''}`}>
        <div className="snackbar-header">
          {downloadState.status === 'downloading' && <Loader2 className="animate-spin" style={{ color: 'var(--accent)' }} size={24} />}
          {downloadState.status === 'success' && <CheckCircle2 style={{ color: 'var(--success)' }} size={24} />}
          {downloadState.status === 'error' && <AlertCircle style={{ color: 'var(--danger)' }} size={24} />}
          
          <span>
            {downloadState.status === 'downloading' ? 'Bundling & Downloading...' : 
             downloadState.status === 'success' ? 'Download Complete!' : 'Download Failed'}
          </span>
        </div>
        
        {downloadState.status === 'downloading' && (
          <>
            <div className="progress-bar-bg">
              <div 
                className="progress-bar-fill"
                style={{ width: `${downloadState.progress}%` }}
              />
            </div>
            <div className="progress-stats">
              <span>{formatBytes(downloadState.downloadedBytes)}</span>
              <span>~{formatBytes(downloadState.totalBytes)}</span>
            </div>
          </>
        )}
      </div>

      <style>{`
        .animate-spin {
          animation: spin 1s linear infinite;
        }
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}

export default App;
