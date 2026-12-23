/**
 * Pictures for a listing's sales documents.
 *
 * They are illustrations made with an AI image tool for a fictional building.
 * They are scenery, like the neighborhood: nothing in them is evidence about
 * the property, and the game never reads them. Files live in public/om.
 */
export interface Photo {
  readonly src: string;
  readonly caption: string;
}

const base = import.meta.env.BASE_URL;

const SETS: Record<string, readonly Photo[]> = {
  "marlowe-court": [
    { src: `${base}om/front.jpg`, caption: "Street front" },
    { src: `${base}om/back.jpg`, caption: "Rear parking and stairs" },
    { src: `${base}om/living-room.jpg`, caption: "Typical living room" },
    { src: `${base}om/kitchen.jpg`, caption: "Typical kitchen" },
  ],
};

export const photosFor = (listingId: string): readonly Photo[] => SETS[listingId] ?? [];

export const PHOTO_NOTE = "Pictures are illustrations made with an AI image tool for this fictional building. They are not evidence about the property.";
