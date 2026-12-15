export type ExternalLink = {
  label: string;
  url: string;
};

export type Category = {
  id: string;
  name: string;
  sort_order: number;
  created_at: string;
};

export type Company = {
  id: string;
  category_id: string;
  name: string;
  slug: string;
  description: string;
  links: ExternalLink[];
  sort_order: number;
  created_at: string;
};

export type Series = {
  id: string;
  company_id: string;
  category_name: string;
  name: string;
  slug: string;
  unit_type: "formation" | "vehicle";
  description: string;
  links: ExternalLink[];
  sort_order: number;
  created_at: string;
};

export type Depot = {
  id: string;
  series_id: string;
  name: string;
  sort_order: number;
  created_at: string;
};

export type Unit = {
  id: string;
  series_id: string;
  depot_id: string | null;
  name: string;
  is_active: boolean;
  description: string;
  links: ExternalLink[];
  sort_order: number;
  created_at: string;
};

export type Car = {
  id: string;
  unit_id: string;
  car_number: string;
  car_type: string;
  position: number;
  has_page: boolean;
  merged_into_car_id: string | null;
  description: string;
  links: ExternalLink[];
  created_at: string;
};

export type Photo = {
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
  created_at: string;
};
