export interface ExternalLink {
  label: string;
  url: string;
}

export interface Category {
  id: string;
  name: string;
  sort_order: number;
}

export interface Company {
  id: string;
  category_id: string;
  name: string;
  slug: string;
  description: string;
  links: ExternalLink[];
  sort_order: number;
}

export interface Series {
  id: string;
  company_id: string;
  name: string;
  slug: string;
  unit_type: "formation" | "vehicle";
  description: string;
  links: ExternalLink[];
  sort_order: number;
}

export interface Depot {
  id: string;
  series_id: string;
  name: string;
  sort_order: number;
}

export interface Unit {
  id: string;
  series_id: string;
  depot_id: string | null;
  name: string;
  is_active: boolean;
  description: string;
  links: ExternalLink[];
  sort_order: number;
}

export interface Car {
  id: string;
  unit_id: string;
  car_number: string;
  car_type: string;
  position: number;
  description: string;
  links: ExternalLink[];
}

export interface Photo {
  id: string;
  unit_id: string;
  car_id: string | null;
  image_url: string;
  shot_date: string | null;
  location: string;
  train_number: string;
  train_type_dest: string;
  note: string;
  is_representative: boolean;
}
