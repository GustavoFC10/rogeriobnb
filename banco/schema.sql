CREATE TABLE IF NOT EXISTS imoveis (
  airbnb_id TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  titulo TEXT,
  localidade TEXT,
  tipo TEXT,
  quartos INTEGER,
  camas INTEGER,
  banheiros_texto TEXT,
  nota REAL,
  numero_avaliacoes INTEGER,
  dados_json TEXT NOT NULL DEFAULT '{}',
  observado_em TEXT
) STRICT;

CREATE INDEX IF NOT EXISTS idx_imoveis_localidade ON imoveis (localidade);
