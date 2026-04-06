import { useCallback, useEffect, useState } from 'react'
import { readJSON, writeJSON } from '../utils/storage'

export function useLogiqStorage(key, initial) {
  const [data, setData] = useState(() => readJSON(key, initial))

  const save = useCallback(
    (next) => {
      const v = typeof next === 'function' ? next(readJSON(key, initial)) : next
      writeJSON(key, v)
      setData(v)
    },
    [key, initial]
  )

  useEffect(() => {
    const onBrowserStorage = (e) => {
      if (e.key === key) setData(readJSON(key, initial))
    }
    const onLogiq = (e) => {
      if (!e.detail?.key || e.detail.key === key) {
        setData(readJSON(key, initial))
      }
    }
    window.addEventListener('storage', onBrowserStorage)
    window.addEventListener('logiq-storage', onLogiq)
    return () => {
      window.removeEventListener('storage', onBrowserStorage)
      window.removeEventListener('logiq-storage', onLogiq)
    }
  }, [key, initial])

  return [data, save]
}
