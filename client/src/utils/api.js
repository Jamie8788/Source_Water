import axios from 'axios'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3001/api',
  timeout: 90000,
})

// Seconds until a JWT expires (null if it can't be read). Only used to decide
// whether to refresh; the server still verifies every token.
function secondsLeft(token) {
  try {
    const p = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    return typeof p.exp === 'number' ? p.exp - Date.now() / 1000 : null
  } catch { return null }
}

let refreshing = null
api.interceptors.request.use(async config => {
  // Prefer Supabase token, fallback to legacy JWT
  let token = localStorage.getItem('sb_access_token') || localStorage.getItem('sw_token')
  // A tab left open past the Supabase token's 1-hour life still looks signed
  // in, but routes that only *optionally* check sign-in (Ask Water, AI logs)
  // would quietly treat the person as anonymous. Refresh first when it's
  // expired or about to be. Only touches Supabase tokens, never legacy ones.
  if (token && token === localStorage.getItem('sb_access_token')) {
    const left = secondsLeft(token)
    if (left !== null && left < 30) {
      try {
        refreshing = refreshing || import('../lib/supabase')
          .then(({ supabase }) => supabase.auth.refreshSession())
          .finally(() => { setTimeout(() => { refreshing = null }, 0) })
        const { data } = await refreshing
        const fresh = data?.session?.access_token
        if (fresh) { localStorage.setItem('sb_access_token', fresh); token = fresh }
      } catch (_) { /* fall through with the old token; the 401 handler below still applies */ }
    }
  }
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  res => res,
  async err => {
    if (err.response?.status === 401) {
      localStorage.removeItem('sw_token')
      // Try to refresh the Supabase session before giving up
      try {
        const { supabase } = await import('../lib/supabase')
        const { data } = await supabase.auth.refreshSession()
        if (data?.session?.access_token) {
          // Got a fresh token — update storage and retry the original request
          localStorage.setItem('sb_access_token', data.session.access_token)
          err.config.headers.Authorization = `Bearer ${data.session.access_token}`
          return api.request(err.config)
        }
      } catch (_) {}
      // Refresh failed — clear everything and redirect to login
      localStorage.removeItem('sb_access_token')
      localStorage.removeItem('sw_user')
      window.location.href = '/'
    }
    return Promise.reject(err)
  }
)

export default api
