/*
 * Nomes das famílias novas da biblioteca de 0.2.9 nos três idiomas (pt é o `nome` da própria família; en e es ficam aqui).
 * Chave = id da família. O teste confere que cada família nova tem as três línguas preenchidas.
 */

export interface NomeFamiliaI18n {
  pt: string;
  en: string;
  es: string;
}

export const NOMES_FAMILIAS_NOVAS: Readonly<Record<string, NomeFamiliaI18n>> = {
  fam_banheira_embutir: { pt: 'Banheira de embutir retangular', en: 'Rectangular built-in bathtub', es: 'Bañera rectangular empotrada' },
  fam_banheira_apoio: { pt: 'Banheira oval de apoio', en: 'Oval freestanding bathtub', es: 'Bañera oval exenta' },
  fam_ducha_teto: { pt: 'Ducha de teto quadrada com registro', en: 'Square ceiling shower with valve', es: 'Ducha de techo cuadrada con llave' },
  fam_box_vidro: { pt: 'Box de vidro de canto com porta de correr', en: 'Corner glass shower enclosure with sliding door', es: 'Mampara de esquina con puerta corredera' },
  fam_churrasqueira_bancada: { pt: 'Churrasqueira de bancada com coifa', en: 'Countertop barbecue with hood', es: 'Parrilla de encimera con campana' },
  fam_espreguicadeira: { pt: 'Espreguiçadeira de área externa', en: 'Outdoor sun lounger', es: 'Tumbona de exterior' },
  fam_espreguicadeira_prainha: { pt: 'Espreguiçadeira de prainha', en: 'Water-entry sun lounger', es: 'Tumbona para agua' },
  fam_closet_sapateira: { pt: 'Sapateira de closet', en: 'Closet shoe rack', es: 'Zapatero de vestidor' },
  fam_closet_cabideiro: { pt: 'Cabideiro de closet', en: 'Closet hanging module', es: 'Módulo colgador de vestidor' },
  fam_closet_gaveteiro: { pt: 'Gaveteiro de closet', en: 'Closet drawer unit', es: 'Cajonera de vestidor' },
  fam_adega_sob_bancada: { pt: 'Adega climatizada sob bancada', en: 'Under-counter wine cooler', es: 'Bodega climatizada bajo encimera' },
  fam_adega_coluna: { pt: 'Adega climatizada de coluna', en: 'Tall wine cooler column', es: 'Bodega climatizada columna' },
};
