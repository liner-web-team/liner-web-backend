import { Type, type TSchema, type TUnion, type TNull } from '@sinclair/typebox';
export { Cover, Track, TrackId } from '../tracks/track-schema.js';

//Общие схемы ответов внутреннего каталога.
export function Nullable<T extends TSchema>(schema: T): TUnion<[T, TNull]> {
  return Type.Union([schema, Type.Null()]);
}

export function Items<T extends TSchema>(item: T) {
  return Type.Object({ items: Type.Array(item) });
}
