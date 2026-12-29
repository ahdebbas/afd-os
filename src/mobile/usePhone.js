import { useSyncExternalStore } from 'react'

const query = window.matchMedia('(max-width: 599px)')
function subscribe(listener) {
  query.addEventListener('change', listener)
  return () => query.removeEventListener('change', listener)
}
export default function usePhone() {
  return useSyncExternalStore(subscribe, () => query.matches)
}
