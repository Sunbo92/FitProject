import { useLiveQuery } from 'dexie-react-hooks'
import { MEAL_DATA } from '../data/meals'
import { db, type WeeklyMenu } from '../db/db'
import { setBought, setInStock } from '../db/menu'
import { shoppingList, type ShoppingItem } from '../engines/menu'
import { formatQuantity } from '../engines/nutrition'
import { XpBar } from './game'
import { Card } from './Screen'

function quantity({ needed, missing, unit }: ShoppingItem): string {
  if (missing === 0 || missing === needed) return formatQuantity(needed, unit)
  return `encore ${formatQuantity(missing, unit)}`
}

export function ShoppingView({ menu, servings }: { menu: WeeklyMenu; servings: number }) {
  const stock = useLiveQuery(() => db.pantry.toCollection().primaryKeys(), [])
  if (!stock) return null
  const { aisles, inStock } = shoppingList(menu, servings, MEAL_DATA, menu.bought, stock)
  const items = aisles.flatMap((aisle) => aisle.items)
  const done = items.filter((item) => item.missing === 0).length

  return (
    <>
      <p>Pour {menu.dinners.length} {menu.dinners.length > 1 ? 'dîners' : 'dîner'} à {servings}. Touche un article pour le cocher.</p>
      <XpBar value={done} max={items.length} label="articles" />
      {items.length > 0 && done === items.length && <p className="victory">Courses terminées, bien joué !</p>}
      {aisles.map(({ name, items: list }) => (
        <section key={name} className="aisle">
          <h2>{name}</h2>
          {list.map((item) => (
            <div key={item.id} className="shop">
              <label>
                <input
                  type="checkbox"
                  checked={item.missing === 0}
                  onChange={() => void setBought(db, menu.id, item.id, item.missing === 0 ? 0 : item.needed)}
                />
                <span>{item.name}</span>
                <strong>{quantity(item)}</strong>
              </label>
              {name === 'Épicerie' && (
                <button type="button" className="change" aria-label={`En stock : ${item.name}`} onClick={() => void setInStock(db, item.id, true)}>
                  En stock
                </button>
              )}
            </div>
          ))}
        </section>
      ))}
      <Card title="Déjà dans tes placards">
        {inStock.length === 0 ? (
          <p>Touche « En stock » sur les produits d’épicerie que tu as déjà. Ils ne reviendront plus dans la liste tant que tu ne les remets pas.</p>
        ) : (
          <>
            <p>Touche un produit quand il est fini pour le remettre dans la liste.</p>
            {inStock.map((item) => (
              <button key={item.id} type="button" className="row" onClick={() => void setInStock(db, item.id, false)}>
                {item.name}
                <small>Il en faut {formatQuantity(item.needed, item.unit)} pour ce menu</small>
              </button>
            ))}
          </>
        )}
      </Card>
    </>
  )
}
