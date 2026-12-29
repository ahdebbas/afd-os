import { useState } from 'react'
import { foodPhoto, foodPhotoIndex } from './usualFoods'

export function FoodImage({ item, className = '' }) {
  const image = foodPhoto(item)
  const index = foodPhotoIndex(item?.name)
  const [failed, setFailed] = useState(false)

  return <span className={`food-item-image ${className}`} aria-hidden="true">
    {image && !failed
      ? <img src={image} alt="" onError={() => setFailed(true)} />
      : index >= 0
        ? <span className="food-library-sprite" style={{ backgroundPosition: `${(index % 3) * 50}% ${index > 2 ? '100%' : '0%'}` }} />
        : <span className="food-item-emoji">{item?.emoji || '🍽️'}</span>}
  </span>
}
