import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import './login.css'
import { useAuth } from '../auth/useAuth.js'
import magLogo from '../assets/Logo_Mag_Principal_Fond_Blanc@4x.webp'

export default function Login() {
  const { user, status, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (status === 'ready' && user) return <Navigate to={location.state?.from?.pathname ?? '/'} replace />

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await login(email, password)
      navigate(location.state?.from?.pathname ?? '/', { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface p-4">
      <form onSubmit={submit} className="lg-card w-full rounded-[28px] bg-white p-8" noValidate>
        <img src={magLogo} alt="Mag" className="mx-auto h-16 max-w-[220px] object-contain" />
        <p className="t lg-subtitle mt-1 text-center text-gaia-700/70">Connexion à votre espace</p>

        <label className="mt-6 block">
          <span className="t lg-label text-gaia-700/70">Adresse email</span>
          <input
            type="email"
            autoComplete="username"
            required
            maxLength={160}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="t lg-input mt-1 w-full rounded-xl bg-surface px-4 py-2 outline-none focus:ring-2 focus:ring-gaia-500"
          />
        </label>

        <label className="mt-4 block">
          <span className="t lg-label text-gaia-700/70">Mot de passe</span>
          <span className="relative mt-1 block">
            <input
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              maxLength={200}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="t lg-input w-full rounded-xl bg-surface py-2 pl-4 pr-12 outline-none focus:ring-2 focus:ring-gaia-500"
            />
            <button
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
              aria-pressed={showPassword}
              className="absolute inset-y-0 right-0 flex items-center px-4 text-gaia-700/70 hover:text-gaia-700"
            >
              {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
            </button>
          </span>
        </label>

        {error && (
          <p role="alert" className="t lg-error mt-4 text-danger">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="mt-6 w-full rounded-full bg-gaia-700 py-2 text-white transition-opacity disabled:opacity-60"
        >
          <span className="t lg-button">{busy ? 'Connexion…' : 'Se connecter'}</span>
        </button>
      </form>
    </main>
  )
}
