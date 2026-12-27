export interface Currency {
  code: string;
  name: string;
  symbol: string;
}

export interface Category {
  id: string;
  name: string;
  icon: string | null;
  colour: string | null;
  is_system: boolean;
  is_selected: boolean;
}

export interface CurrencyPreferenceResponse {
  message: string;
  preferred_currency_code: string;
}

export interface CurrencyPreferenceValue {
  preferred_currency_code: string;
}

export interface CategorySelectionResponse {
  message: string;
  selected_category_ids: string[];
}
