'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import axios from 'axios';

export default function PhotobookApp() {
	const videoRef = useRef(null);
	const canvasRef = useRef(null);
	const fileInputRef = useRef(null);
	const streamRef = useRef(null);

	const [loading, setLoading] = useState(false);
	const [error, setError] = useState(null);
	const [success, setSuccess] = useState(false);
	const [generatedImage, setGeneratedImage] = useState(null);
	const [originalImage, setOriginalImage] = useState(null);
	const [selectedTheme, setSelectedTheme] = useState('mario');
	const [themes, setThemes] = useState([]);
	const [cameraActive, setCameraActive] = useState(false);
	const [cameraReady, setCameraReady] = useState(false);

	const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

	const STATIC_THEMES = [
		{ id: 'mario', name: 'Super Mario Bros', emoji: '🍄' },
		{ id: 'halloween', name: 'Halloween', emoji: '👻' },
		{ id: 'superhero', name: 'Superhéroe', emoji: '🦸' },
		{ id: 'neon', name: 'Cyberpunk Neon', emoji: '⚡' },
		{ id: 'fantastic4', name: '4 Fantásticos', emoji: '🔥' },
		{ id: 'pirates', name: 'Piratas del Caribe', emoji: '🏴‍☠️' },
	];

	useEffect(() => {
		fetchThemes();
		// Inject keyframe animation
		const style = document.createElement('style');
		style.textContent = `
      @keyframes spin { to { transform: rotate(360deg); } }
      @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.5} }
      @keyframes fadeIn { from{opacity:0;transform:translateY(10px)} to{opacity:1;transform:translateY(0)} }
    `;
		document.head.appendChild(style);
		return () => document.head.removeChild(style);
	}, []);

	const fetchThemes = async () => {
		try {
			const response = await axios.get(`${API_URL}/api/themes`);
			if (response.data.themes?.length) setThemes(response.data.themes);
			else setThemes(STATIC_THEMES);
		} catch {
			setThemes(STATIC_THEMES);
		}
	};

	// ─── CAMERA ──────────────────────────────────────────────────────────────

	// The video element must already be in the DOM before we assign srcObject.
	// We render <video> always (hidden when not active) so the ref is always available.
	const startCamera = async () => {
		setError(null);
		setCameraActive(true); // show the video element first
		setCameraReady(false);
	};

	// Called once cameraActive=true and the <video> has mounted / updated
	useEffect(() => {
		if (!cameraActive) return;

		let cancelled = false;
		(async () => {
			try {
				const stream = await navigator.mediaDevices.getUserMedia({
					video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
					audio: false,
				});
				if (cancelled) {
					stream.getTracks().forEach((t) => t.stop());
					return;
				}
				streamRef.current = stream;
				if (videoRef.current) {
					videoRef.current.srcObject = stream;
					videoRef.current.onloadedmetadata = () => {
						videoRef.current.play();
						setCameraReady(true);
					};
				}
			} catch (err) {
				if (!cancelled) {
					setError('No se pudo acceder a la cámara. Verifica los permisos del navegador.');
					setCameraActive(false);
				}
			}
		})();

		return () => {
			cancelled = true;
		};
	}, [cameraActive]);

	const stopCamera = useCallback(() => {
		if (streamRef.current) {
			streamRef.current.getTracks().forEach((t) => t.stop());
			streamRef.current = null;
		}
		if (videoRef.current) videoRef.current.srcObject = null;
		setCameraActive(false);
		setCameraReady(false);
	}, []);

	const capturePhoto = () => {
		if (!videoRef.current || !canvasRef.current) return;
		const video = videoRef.current;
		const canvas = canvasRef.current;
		canvas.width = video.videoWidth || 640;
		canvas.height = video.videoHeight || 480;
		canvas.getContext('2d').drawImage(video, 0, 0);
		canvas.toBlob(
			(blob) => {
				if (!blob) return;
				const file = new File([blob], `photo-${Date.now()}.jpg`, { type: 'image/jpeg' });
				setOriginalImage(URL.createObjectURL(blob));
				stopCamera();
				processImage(file);
			},
			'image/jpeg',
			0.95,
		);
	};

	// ─── FILE UPLOAD ──────────────────────────────────────────────────────────

	const handleFileSelect = (event) => {
		const file = event.target.files?.[0];
		if (!file) return;
		if (!file.type.startsWith('image/')) {
			setError('Por favor selecciona una imagen válida (JPG, PNG, WEBP...)');
			return;
		}
		setOriginalImage(URL.createObjectURL(file));
		processImage(file);
		// Reset input so same file can be re-selected
		event.target.value = '';
	};

	// ─── PROCESS / SEND TO BACKEND ────────────────────────────────────────────

	const processImage = async (file) => {
		setLoading(true);
		setError(null);
		setSuccess(false);
		setGeneratedImage(null);

		try {
			const formData = new FormData();
			formData.append('photo', file);
			formData.append('theme', selectedTheme);

			const response = await axios.post(`${API_URL}/api/generate`, formData, {
				headers: { 'Content-Type': 'multipart/form-data' },
				timeout: 180000, // 3 min — DALL-E can be slow
			});

			if (response.data.success) {
				// gpt-image-1 returns a local path — prepend API_URL to display it
				const imgPath = response.data.data.aiImage;
				const fullUrl = imgPath.startsWith('http') ? imgPath : `${API_URL}${imgPath}`;
				setGeneratedImage(fullUrl);
				setSuccess(true);
			}
		} catch (err) {
			const msg = err.response?.data?.error || err.message || 'Error desconocido';
			setError(`Error: ${msg}`);
		} finally {
			setLoading(false);
		}
	};

	// ─── RESET ────────────────────────────────────────────────────────────────

	const resetAll = () => {
		stopCamera();
		setOriginalImage(null);
		setGeneratedImage(null);
		setSuccess(false);
		setError(null);
	};

	// ─── DOWNLOAD ────────────────────────────────────────────────────────────

	const downloadImage = async () => {
		if (!generatedImage) return;
		try {
			const response = await axios.get(generatedImage, { responseType: 'blob' });
			const url = URL.createObjectURL(new Blob([response.data]));
			const link = document.createElement('a');
			link.href = url;
			link.download = `photobook-${Date.now()}.png`;
			document.body.appendChild(link);
			link.click();
			document.body.removeChild(link);
			URL.revokeObjectURL(url);
		} catch {
			setError('Error descargando imagen. Intenta clic derecho → Guardar imagen.');
		}
	};

	const shareToWhatsApp = () => {
		if (!generatedImage) return;
		const text = '¡Mira mi foto generada con IA! 📸✨ ' + generatedImage;
		window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
	};

	const shareToSocial = (platform) => {
		if (!generatedImage) return;
		const text = 'Genera tu foto con IA en nuestro Photobook ✨ #PhotobookIA';
		const urls = {
			facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(generatedImage)}`,
			twitter: `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(generatedImage)}`,
		};
		if (platform === 'instagram' || platform === 'tiktok') {
			downloadImage();
			alert(`Imagen descargada. Ábrela en ${platform} para publicarla.`);
		} else if (urls[platform]) {
			window.open(urls[platform], '_blank');
		}
	};

	// ─── RENDER ───────────────────────────────────────────────────────────────

	const displayThemes = themes.length ? themes : STATIC_THEMES;
	const showPlaceholder = !cameraActive && !originalImage;

	return (
		<div style={s.container}>
			{/* ── Header ── */}
			<header style={s.header}>
				<h1 style={s.title}>📸 Photobook IA</h1>
				<p style={s.subtitle}>Transforma tu foto con Inteligencia Artificial</p>
			</header>

			<main style={s.main}>
				{/* ── LEFT PANEL ── */}
				<section style={s.panel}>
					<div style={s.card}>
						<h2 style={s.cardTitle}>📷 Tu foto</h2>

						{/* Video is ALWAYS in the DOM so ref is available — hidden when not active */}
						<video
							ref={videoRef}
							autoPlay
							playsInline
							muted
							style={{ ...s.video, display: cameraActive ? 'block' : 'none' }}
						/>

						{/* Camera loading indicator */}
						{cameraActive && !cameraReady && (
							<div style={s.cameraLoading}>
								<div style={s.spinner} />
								<p>Iniciando cámara...</p>
							</div>
						)}

						{/* Original image preview */}
						{originalImage && !cameraActive && (
							<img
								src={originalImage}
								alt="Tu foto"
								style={s.preview}
							/>
						)}

						{/* Placeholder */}
						{showPlaceholder && (
							<div style={s.placeholder}>
								<span style={s.bigEmoji}>🤳</span>
								<p style={s.placeholderText}>Toma o carga una foto para empezar</p>
							</div>
						)}

						<canvas
							ref={canvasRef}
							style={{ display: 'none' }}
						/>

						{/* Action buttons */}
						<div style={s.btnRow}>
							{showPlaceholder && (
								<>
									<button
										onClick={startCamera}
										style={{ ...s.btn, background: '#3b82f6' }}
									>
										📹 Usar cámara
									</button>
									<button
										onClick={() => fileInputRef.current?.click()}
										style={{ ...s.btn, background: '#10b981' }}
									>
										🖼️ Cargar imagen
									</button>
									<input
										ref={fileInputRef}
										type="file"
										accept="image/*"
										onChange={handleFileSelect}
										style={{ display: 'none' }}
									/>
								</>
							)}

							{cameraActive && (
								<>
									<button
										onClick={capturePhoto}
										disabled={!cameraReady}
										style={{ ...s.btn, background: cameraReady ? '#ef4444' : '#9ca3af' }}
									>
										📸 {cameraReady ? 'Capturar foto' : 'Esperando cámara...'}
									</button>
									<button
										onClick={stopCamera}
										style={{ ...s.btn, background: '#6b7280' }}
									>
										✖ Cancelar
									</button>
								</>
							)}

							{originalImage && !cameraActive && (
								<button
									onClick={resetAll}
									style={{ ...s.btn, background: '#6b7280', gridColumn: '1 / -1' }}
								>
									🔄 Nueva foto
								</button>
							)}
						</div>
					</div>

					{/* ── Theme selector ── */}
					<div style={s.card}>
						<h2 style={s.cardTitle}>🎨 Elige un tema</h2>
						<div style={s.themeGrid}>
							{displayThemes.map((theme) => (
								<button
									key={theme.id}
									onClick={() => setSelectedTheme(theme.id)}
									style={{
										...s.themeBtn,
										...(selectedTheme === theme.id ? s.themeBtnActive : {}),
									}}
								>
									<span style={{ fontSize: '2rem' }}>{theme.emoji}</span>
									<span style={{ fontSize: '0.78rem', fontWeight: 600 }}>{theme.name}</span>
								</button>
							))}
						</div>
					</div>
				</section>

				{/* ── RIGHT PANEL ── */}
				<section style={s.panel}>
					{/* Loading */}
					{loading && (
						<div style={{ ...s.card, textAlign: 'center', padding: '50px 20px' }}>
							<div style={{ ...s.spinner, width: 56, height: 56, margin: '0 auto 20px' }} />
							<p style={{ fontWeight: 700, fontSize: '1.1rem', color: '#1e293b' }}>
								Generando tu imagen con IA... 🤖
							</p>
							<p style={{ color: '#64748b', marginTop: 8 }}>Esto puede tardar entre 30 y 90 segundos</p>
						</div>
					)}

					{/* Error */}
					{error && (
						<div style={s.errorCard}>
							<strong>❌ Error</strong>
							<p style={{ margin: '8px 0 0' }}>{error}</p>
							<button
								onClick={() => setError(null)}
								style={{ ...s.btn, background: '#ef4444', marginTop: 12 }}
							>
								Cerrar
							</button>
						</div>
					)}

					{/* Result */}
					{generatedImage && !loading && (
						<div style={{ ...s.card, animation: 'fadeIn 0.5s ease' }}>
							<h2 style={s.cardTitle}>✨ Resultado</h2>
							<img
								src={generatedImage}
								alt="Foto generada"
								style={s.result}
							/>

							<div style={s.shareSection}>
								<h3 style={{ marginBottom: 12, color: '#1e293b' }}>Comparte tu foto</h3>
								<div style={s.shareGrid}>
									<button
										onClick={shareToWhatsApp}
										style={{ ...s.shareBtn, background: '#25d366' }}
									>
										💬 WhatsApp
									</button>
									<button
										onClick={() => shareToSocial('facebook')}
										style={{ ...s.shareBtn, background: '#1877f2' }}
									>
										📘 Facebook
									</button>
									<button
										onClick={() => shareToSocial('twitter')}
										style={{ ...s.shareBtn, background: '#1da1f2' }}
									>
										𝕏 Twitter
									</button>
									<button
										onClick={() => shareToSocial('instagram')}
										style={{ ...s.shareBtn, background: '#e1306c' }}
									>
										📷 Instagram
									</button>
									<button
										onClick={downloadImage}
										style={{ ...s.shareBtn, background: '#334155', gridColumn: '1 / -1' }}
									>
										💾 Descargar imagen
									</button>
								</div>
							</div>
						</div>
					)}

					{/* Empty state */}
					{!loading && !generatedImage && !error && (
						<div style={{ ...s.card, textAlign: 'center', padding: '60px 20px', color: '#94a3b8' }}>
							<span style={{ fontSize: '4rem' }}>🖼️</span>
							<p style={{ marginTop: 16, fontSize: '1.05rem' }}>Tu imagen generada aparecerá aquí</p>
							<p style={{ fontSize: '0.85rem', marginTop: 8 }}>
								Selecciona un tema, carga una foto y deja que la IA haga su magia
							</p>
						</div>
					)}
				</section>
			</main>

			<footer style={s.footer}>
				<p>© 2024 Photobook IA — Powered by OpenAI</p>
			</footer>
		</div>
	);
}

// ─── STYLES ───────────────────────────────────────────────────────────────────

const s = {
	container: {
		minHeight: '100vh',
		backgroundColor: '#f1f5f9',
		fontFamily: "'Segoe UI', system-ui, sans-serif",
		display: 'flex',
		flexDirection: 'column',
	},
	header: {
		background: 'linear-gradient(135deg, #1e293b 0%, #334155 100%)',
		color: '#fff',
		padding: '28px 24px',
		textAlign: 'center',
	},
	title: { fontSize: '2rem', margin: 0, fontWeight: 800, letterSpacing: '-0.5px' },
	subtitle: { margin: '8px 0 0', opacity: 0.75, fontSize: '1rem' },
	main: {
		display: 'grid',
		gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
		gap: 24,
		padding: 24,
		maxWidth: 1200,
		width: '100%',
		margin: '0 auto',
		flex: 1,
		boxSizing: 'border-box',
	},
	panel: { display: 'flex', flexDirection: 'column', gap: 20 },
	card: {
		background: '#fff',
		borderRadius: 16,
		padding: 24,
		boxShadow: '0 1px 3px rgba(0,0,0,0.08), 0 4px 16px rgba(0,0,0,0.04)',
	},
	cardTitle: { fontSize: '1.1rem', fontWeight: 700, margin: '0 0 16px', color: '#1e293b' },
	video: {
		width: '100%',
		maxHeight: 380,
		borderRadius: 10,
		objectFit: 'cover',
		background: '#000',
		marginBottom: 14,
		display: 'block',
	},
	preview: {
		width: '100%',
		maxHeight: 380,
		borderRadius: 10,
		objectFit: 'cover',
		marginBottom: 14,
		display: 'block',
	},
	result: {
		width: '100%',
		borderRadius: 10,
		marginBottom: 16,
		display: 'block',
	},
	placeholder: {
		background: '#f8fafc',
		border: '2px dashed #cbd5e1',
		borderRadius: 10,
		padding: '48px 20px',
		textAlign: 'center',
		marginBottom: 14,
	},
	bigEmoji: { fontSize: '3.5rem' },
	placeholderText: { color: '#64748b', margin: '12px 0 0', fontSize: '0.95rem' },
	cameraLoading: {
		textAlign: 'center',
		padding: '32px 20px',
		color: '#64748b',
		marginBottom: 14,
	},
	btnRow: {
		display: 'grid',
		gridTemplateColumns: '1fr 1fr',
		gap: 10,
	},
	btn: {
		padding: '11px 14px',
		fontSize: '0.9rem',
		fontWeight: 600,
		border: 'none',
		borderRadius: 8,
		color: '#fff',
		cursor: 'pointer',
		transition: 'opacity 0.2s',
	},
	themeGrid: {
		display: 'grid',
		gridTemplateColumns: '1fr 1fr 1fr',
		gap: 10,
	},
	themeBtn: {
		display: 'flex',
		flexDirection: 'column',
		alignItems: 'center',
		gap: 6,
		padding: '14px 8px',
		border: '2px solid #e2e8f0',
		borderRadius: 10,
		background: '#f8fafc',
		cursor: 'pointer',
		transition: 'all 0.2s',
		color: '#334155',
	},
	themeBtnActive: {
		border: '2px solid #3b82f6',
		background: '#eff6ff',
		color: '#1d4ed8',
	},
	shareSection: { borderTop: '1px solid #f1f5f9', paddingTop: 16, marginTop: 4 },
	shareGrid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 },
	shareBtn: {
		padding: '10px 8px',
		fontSize: '0.85rem',
		fontWeight: 600,
		border: 'none',
		borderRadius: 8,
		color: '#fff',
		cursor: 'pointer',
	},
	spinner: {
		width: 36,
		height: 36,
		border: '3px solid #e2e8f0',
		borderTopColor: '#3b82f6',
		borderRadius: '50%',
		animation: 'spin 0.8s linear infinite',
		margin: '0 auto',
	},
	errorCard: {
		background: '#fef2f2',
		border: '1px solid #fca5a5',
		borderRadius: 12,
		padding: 20,
		color: '#b91c1c',
	},
	footer: {
		textAlign: 'center',
		padding: '16px',
		background: '#1e293b',
		color: '#94a3b8',
		fontSize: '0.85rem',
	},
};
