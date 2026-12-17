ALTER TABLE public.species
  ADD COLUMN IF NOT EXISTS iucn_year integer;

ALTER TABLE public.fungi_species
  ADD COLUMN IF NOT EXISTS iucn_year integer;

COMMENT ON COLUMN public.species.iucn_year IS 'IUCN Red List assessment publication year';
COMMENT ON COLUMN public.fungi_species.iucn_year IS 'IUCN Red List assessment publication year';
