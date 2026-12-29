const dishes = [
  { id: 'glow-protein-bar', name: "Glow's Protein Bar", kcal: 145, protein: 14, carbs: 6, fat: 7, category: 'Snacks' },
  { id: 'glow-philly-steak', name: "Glow's Philly Steak", kcal: 380, protein: 42, carbs: 28, fat: 11, category: 'Meals' },
]

export const isUsualFood = item => dishes.some(dish => dish.id === item?.id)
export const isArlaProteinPudding = item => /arla.*protein.*pudding|protein pudding.*arla/i.test(item?.name || '')

export const foodPhoto = item => {
  const name = item?.name || ''
  if (isArlaProteinPudding(item)) {
    return /chocolate/i.test(name)
      ? 'https://images.arla.com/recordid/CBF622D7-0106-4F55-B2EBD926122DA1B4/picture.jpg?width=1300&height=525&mode=max&format=webp'
      : 'https://images.arla.com/recordid/52D103FC-F686-4BE9-B7FA6D3E9B6FFB2E/picture.jpg?width=1300&height=525&mode=max&format=webp'
  }
  if (item?.id === 'p8') return '/food/tawook-breast-platter.jpg'
  return isUsualFood(item) ? '/food/' + item.id + '.jpg' : null
}

export const FOOD_CATEGORIES = ['Breakfast', 'Snacks', 'Meals', 'Build', 'Drinks', 'Other']
export function foodInCategory(item, category) {
  if (category === 'Meals' && item.category === 'Restaurants') return true
  if (category === 'Other') return ![...FOOD_CATEGORIES, 'Restaurants'].includes(item.category) || item.category === 'Other'
  return item.category === category
}

export function foodPhotoIndex(name = '') {
  return [/chicken.*rice|rice.*chicken/i, /boiled egg/i, /latte|iced coffee/i, /egg.*toast|toast.*egg/i, /tawook|tawouk/i, /protein shake|isolate/i].findIndex(pattern => pattern.test(name))
}

// Overlay new defaults on older libraries. Stored edits and removals take precedence.
export function withUsualFoods(saved) {
  return [...dishes.filter(dish => !saved.some(item => item.id === dish.id)), ...saved]
}
