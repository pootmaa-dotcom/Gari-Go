# Geography: 27 governorates, and adding areas without touching the schema

The requirement was support for all 27 governorates with cities, markaz,
districts, neighbourhoods and delivery zones that can be added **as data**, with
no change to the database structure.

## The trick: a tree with a level, not a table per level

```
governorates            27 rows, seeded, stable
  └─ admin_units        level = CITY | MARKAZ | DISTRICT | NEIGHBORHOOD
       └─ admin_units   parent_id → itself, any depth
```

`admin_units` holds every level below the governorate in one table. The level is
an enum column, and each row points at its parent. Adding "المنشأة" as a city, or
"حي الكوثر" as a district inside it, is one `INSERT` from the admin console.

If a new level is ever needed (say `COMPOUND`), it is one enum value, not a new
table and not a migration of existing rows.

Rules kept in code (`packages/shared/src/geo.ts`):

- legal parents: `CITY → GOVERNORATE`, `MARKAZ → GOVERNORATE`,
  `DISTRICT → CITY`, `NEIGHBORHOOD → DISTRICT`
- `path` holds the readable ancestry (`/sohag/sohag-city/al-kawthar`) for
  breadcrumbs and for prefix queries
- `centroidLat/Lng` are optional and only used for "nearest" hints, never as the
  delivery decision

## Delivery zones

A zone belongs either to the platform or to one merchant, and covers either an
administrative unit, a polygon, or a radius:

| `type` | Coverage |
| --- | --- |
| `ADMIN_UNIT` | one `admin_units` row, and everything below it |
| `POLYGON` | GeoJSON in `polygon` |
| `RADIUS` | centre plus `radiusMeters` |

`delivery_fee_rules` hang off a zone: order-value bands with a fee and an ETA.
Several rules per zone, the first matching band wins.

A zone on a city covers every district inside it. The order service walks the
address's ancestry (`unitChain`) and matches any zone in that chain, which is why
a merchant can say "I deliver to Sohag City" once instead of listing 12
districts.

## What is seeded today

All 27 governorates with Arabic and English names, ISO 3166-2 codes and a region
group. For Sohag: Sohag City, El Manshaa, and three districts under Sohag City
(Al Shahid, Al Zohour, Al Kawthar). Two demo merchants with zones and fee bands.

## Adding a governorate's full detail later

The honest note: 27 governorates × every markaz and neighbourhood is tens of
thousands of rows, and the data has to come from somewhere trustworthy
(CAPMAS, or the governorate's own published divisions). The schema takes it as
data; the content is a data-entry or import job, not a code change. An importer
that reads a CSV of `governorate, city, markaz, district` and upserts into
`admin_units` is the right Phase 2 task.
