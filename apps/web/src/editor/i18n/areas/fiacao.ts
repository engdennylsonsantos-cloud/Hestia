/** Textos da fiação como objeto (0.2.9): condutores do trecho, ocupação do eletroduto e ajustes. Paridade nos sete idiomas garantida pelo tipo. */
export const PT_FIACAO = {
  fio_grp: 'Condutores no trecho',
  fio_sem: 'Nenhum condutor passa por este trecho: nenhum circuito chega por ele ao quadro.',
  fio_papel_fase: 'Fase',
  fio_papel_neutro: 'Neutro',
  fio_papel_terra: 'Terra',
  fio_papel_retorno: 'Retorno',
  fio_papel_viajante: 'Viajante',
  fio_linha: '{papel} {secao} mm² · {cor} · {circuito}', // units-ok: seção do condutor em mm²
  fio_cor_preto: 'preto',
  fio_cor_azul: 'azul',
  fio_cor_verde: 'verde',
  fio_cor_amarelo: 'amarelo',
  fio_cor_vermelho: 'vermelho',
  fio_ocupacao: 'Ocupação do eletroduto: {pct} % (limite {limite} %)',
  fio_ocupacao_acima: 'Ocupação acima do limite: {pct} % (limite {limite} %). Aumente o DN ou divida os circuitos.',
  fio_sem_diametro: 'Ocupação não calculada: eletrocalha ou peça sem diâmetro.',
  fio_conferir_ocupacao: 'Eletroduto com {n} condutores ocupa {pct} % (limite {limite} %)',
} as const;

type D = Record<keyof typeof PT_FIACAO, string>;

export const EN_FIACAO: D = {
  fio_grp: 'Conductors in this run',
  fio_sem: 'No conductor runs through this segment: no circuit reaches the panel through it.',
  fio_papel_fase: 'Line',
  fio_papel_neutro: 'Neutral',
  fio_papel_terra: 'Ground',
  fio_papel_retorno: 'Switch leg',
  fio_papel_viajante: 'Traveler',
  fio_linha: '{papel} {secao} mm² · {cor} · {circuito}', // units-ok: conductor cross-section in mm²
  fio_cor_preto: 'black',
  fio_cor_azul: 'blue',
  fio_cor_verde: 'green',
  fio_cor_amarelo: 'yellow',
  fio_cor_vermelho: 'red',
  fio_ocupacao: 'Conduit fill: {pct} % (limit {limite} %)',
  fio_ocupacao_acima: 'Fill above the limit: {pct} % (limit {limite} %). Use a larger DN or split the circuits.',
  fio_sem_diametro: 'Fill not calculated: cable tray or part without a diameter.',
  fio_conferir_ocupacao: 'Conduit with {n} conductors is {pct} % full (limit {limite} %)',
};

export const ES_FIACAO: D = {
  fio_grp: 'Conductores en el tramo',
  fio_sem: 'Ningún conductor pasa por este tramo: ningún circuito llega al cuadro por aquí.',
  fio_papel_fase: 'Fase',
  fio_papel_neutro: 'Neutro',
  fio_papel_terra: 'Tierra',
  fio_papel_retorno: 'Retorno',
  fio_papel_viajante: 'Viajero',
  fio_linha: '{papel} {secao} mm² · {cor} · {circuito}', // units-ok: sección del conductor en mm²
  fio_cor_preto: 'negro',
  fio_cor_azul: 'azul',
  fio_cor_verde: 'verde',
  fio_cor_amarelo: 'amarillo',
  fio_cor_vermelho: 'rojo',
  fio_ocupacao: 'Ocupación del conducto: {pct} % (límite {limite} %)',
  fio_ocupacao_acima: 'Ocupación por encima del límite: {pct} % (límite {limite} %). Aumente el DN o divida los circuitos.',
  fio_sem_diametro: 'Ocupación no calculada: bandeja o pieza sin diámetro.',
  fio_conferir_ocupacao: 'Conducto con {n} conductores ocupado al {pct} % (límite {limite} %)',
};

export const DE_FIACAO: D = {
  fio_grp: 'Leiter im Abschnitt',
  fio_sem: 'Durch diesen Abschnitt läuft kein Leiter: Kein Stromkreis erreicht darüber die Verteilung.',
  fio_papel_fase: 'Außenleiter',
  fio_papel_neutro: 'Neutralleiter',
  fio_papel_terra: 'Schutzleiter',
  fio_papel_retorno: 'Schaltdraht',
  fio_papel_viajante: 'Wechselleiter',
  fio_linha: '{papel} {secao} mm² · {cor} · {circuito}', // units-ok: Leiterquerschnitt in mm²
  fio_cor_preto: 'schwarz',
  fio_cor_azul: 'blau',
  fio_cor_verde: 'grün',
  fio_cor_amarelo: 'gelb',
  fio_cor_vermelho: 'rot',
  fio_ocupacao: 'Rohrfüllung: {pct} % (Grenze {limite} %)',
  fio_ocupacao_acima: 'Füllung über der Grenze: {pct} % (Grenze {limite} %). Größere DN wählen oder Stromkreise teilen.',
  fio_sem_diametro: 'Füllung nicht berechnet: Kabelrinne oder Teil ohne Durchmesser.',
  fio_conferir_ocupacao: 'Rohr mit {n} Leitern ist zu {pct} % gefüllt (Grenze {limite} %)',
};

export const FR_FIACAO: D = {
  fio_grp: 'Conducteurs du tronçon',
  fio_sem: 'Aucun conducteur ne passe par ce tronçon : aucun circuit n’atteint le tableau par ici.',
  fio_papel_fase: 'Phase',
  fio_papel_neutro: 'Neutre',
  fio_papel_terra: 'Terre',
  fio_papel_retorno: 'Retour',
  fio_papel_viajante: 'Navette',
  fio_linha: '{papel} {secao} mm² · {cor} · {circuito}', // units-ok: section du conducteur en mm²
  fio_cor_preto: 'noir',
  fio_cor_azul: 'bleu',
  fio_cor_verde: 'vert',
  fio_cor_amarelo: 'jaune',
  fio_cor_vermelho: 'rouge',
  fio_ocupacao: 'Remplissage du conduit : {pct} % (limite {limite} %)',
  fio_ocupacao_acima: 'Remplissage au-dessus de la limite : {pct} % (limite {limite} %). Augmentez le DN ou séparez les circuits.',
  fio_sem_diametro: 'Remplissage non calculé : chemin de câbles ou pièce sans diamètre.',
  fio_conferir_ocupacao: 'Conduit avec {n} conducteurs rempli à {pct} % (limite {limite} %)',
};

export const IT_FIACAO: D = {
  fio_grp: 'Conduttori nel tratto',
  fio_sem: 'Nessun conduttore passa in questo tratto: nessun circuito raggiunge il quadro da qui.',
  fio_papel_fase: 'Fase',
  fio_papel_neutro: 'Neutro',
  fio_papel_terra: 'Terra',
  fio_papel_retorno: 'Ritorno',
  fio_papel_viajante: 'Invertitore',
  fio_linha: '{papel} {secao} mm² · {cor} · {circuito}', // units-ok: sezione del conduttore in mm²
  fio_cor_preto: 'nero',
  fio_cor_azul: 'blu',
  fio_cor_verde: 'verde',
  fio_cor_amarelo: 'giallo',
  fio_cor_vermelho: 'rosso',
  fio_ocupacao: 'Riempimento del tubo: {pct} % (limite {limite} %)',
  fio_ocupacao_acima: 'Riempimento oltre il limite: {pct} % (limite {limite} %). Aumenta il DN o dividi i circuiti.',
  fio_sem_diametro: 'Riempimento non calcolato: canale o pezzo senza diametro.',
  fio_conferir_ocupacao: 'Tubo con {n} conduttori riempito al {pct} % (limite {limite} %)',
};

export const PL_FIACAO: D = {
  fio_grp: 'Przewody w odcinku',
  fio_sem: 'Przez ten odcinek nie przechodzi żaden przewód: żaden obwód nie dochodzi tędy do rozdzielnicy.',
  fio_papel_fase: 'Faza',
  fio_papel_neutro: 'Neutralny',
  fio_papel_terra: 'Ochronny',
  fio_papel_retorno: 'Powrotny',
  fio_papel_viajante: 'Schodowy',
  fio_linha: '{papel} {secao} mm² · {cor} · {circuito}', // units-ok: przekrój przewodu w mm²
  fio_cor_preto: 'czarny',
  fio_cor_azul: 'niebieski',
  fio_cor_verde: 'zielony',
  fio_cor_amarelo: 'żółty',
  fio_cor_vermelho: 'czerwony',
  fio_ocupacao: 'Wypełnienie rury: {pct} % (limit {limite} %)',
  fio_ocupacao_acima: 'Wypełnienie ponad limit: {pct} % (limit {limite} %). Zwiększ DN lub podziel obwody.',
  fio_sem_diametro: 'Wypełnienie nie obliczone: korytko lub element bez średnicy.',
  fio_conferir_ocupacao: 'Rura z {n} przewodami jest wypełniona w {pct} % (limit {limite} %)',
};
