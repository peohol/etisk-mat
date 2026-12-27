/** SVG-filer importeres som en adresse. Next legger fila ut med innholdet i filnavnet, så den kan mellomlagres. */
declare module "*.svg" {
  const image: { src: string };
  export default image;
}
