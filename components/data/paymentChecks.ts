export type Payment = {
  id:string; owner:number; reference:string; package:string; tokens:number;
  currency:string; amount:string; status:"pending"|"credited"|"rejected"; created:string;
  same_file:boolean; same_reference:boolean; approved:boolean; reason:string;
};
export function matches(row: Pick<Payment,"reference"|"amount"|"currency">, ref:string, amount:string, currency:string) {
  return /^[a-zA-Z0-9 -]{1,90}$/.test(ref) && ref.replace(/[ -]/g,"").toUpperCase()===row.reference &&
    /^\d+\.\d{2}$/.test(amount) && amount===row.amount && currency===row.currency;
}
export function previewURL(image:string) {
  if (typeof image !== "string" || image.length > 7000000 || !image.startsWith("/9j/") ||
      image.length%4 !== 0 || !/^[a-zA-Z0-9+/]+={0,2}$/.test(image)) throw Error("Unexpected image");
  return "data:image/jpeg;base64,"+image;
}
