// The group's twelve hotels, in one place: the Reserve cards' links and the
// Hotel structured data both read this (owner, 2026-12-06). Details are the
// branches' own, as the backend returns them from GET /api/branches/contact;
// the phone is the number each hotel prints on its own site.
//
// `brand` is the branch_code prefix the PMS themes by (fc, rr, ci). The Cordis
// is promoted on the group site but is not one of the twelve and has no data
// here.
export const BRAND_NAMES = {
  fc: "Five Clover",
  rr: "Ring Ruby",
  ci: "Caritas Inn",
};

export const BRANCHES = [
  {
    id: 1,
    brand: "fc",
    name: "Five Clover Monastery Road",
    label: "Monastery Road",
    url: "https://www.monastery.fivecloverhotels.com/",
    address: "Five Clover Hotel, Monastery, By Novare Mall, 10 Monastery Road, Eti-Osa, Sangotedo 101233, Lagos",
    phone: "+2349075105702",
  },
  {
    id: 2,
    brand: "fc",
    name: "Five Clover Abijo",
    label: "Abijo, GRA",
    url: "https://www.abijo.fivecloverhotels.com/",
    address:
      "Five Clover Inn, Abijo GRA, Abijo GRA, Lekki - Epe Expy, behind Rain Oil Filling Station, Lekki 105101, Lagos",
    phone: "+2349042975483",
  },
  {
    id: 10,
    brand: "fc",
    name: "Five Clover Ilupeju",
    label: "Ilupeju",
    url: "https://www.ilupeju.fivecloverhotels.com/",
    address: "Five Clover Hotel, Ilupeju, PZ Park, 36 Town Planning Way, Ilupeju, Lagos 102215, Lagos",
    phone: "+2349111846283",
  },
  {
    id: 14,
    brand: "rr",
    name: "Ring Ruby Bateye",
    label: "Bateye",
    url: "https://www.bateye.ringrubyhotel.com/",
    address: "Ringruby Hotel, Oladipo Bateye, 11 Oladipo Bateye Rd, off Oduduwa Crescent, Ikeja GRA, Ikeja 101233, Lagos",
    phone: "+2349111871291",
  },
  {
    id: 7,
    brand: "rr",
    name: "Ring Ruby Sangotedo",
    label: "United Estate",
    url: "https://www.unitedestate.ringrubyhotel.com/",
    address: "Ringruby Hotel, United Estate, united estate, 21 Mopo Rd, Ajah, Sangotedo 100001, Lagos",
    phone: "+2349077168507",
  },
  {
    id: 8,
    brand: "rr",
    name: "Ring Ruby Eso",
    label: "Eso close, ikeja GRA",
    url: "https://www.eso.ringrubyhotel.com/",
    address: "Ringruby Hotel, Eso Close Ikeja GRA, 4B Eso Cl, off Oduduwa Crescent, Ikeja GRA, Ikeja 100271, Lagos",
    phone: "+2347012931037",
  },
  {
    id: 9,
    brand: "rr",
    name: "Ring Ruby Oduduwa",
    label: "Oduduwa way, ikeja GRA",
    url: "https://www.oduduwa.ringrubyhotel.com/",
    address: "Ringruby Hotel, Oduduwa Way Ikeja GRA, 7 Sade Onigbajo Close, off Oduduwa Way, GRA, Ikeja 100001, Lagos",
    phone: "+2347017393412",
  },
  {
    id: 13,
    brand: "rr",
    name: "Ring Ruby Value County",
    label: "Value County",
    url: "https://www.valuecounty.ringrubyhotel.com/",
    address: "Ringruby Hotel, Value County, Value County Estate, 6 Mary Ilusemiti, Ogidan, Sangotedo 106104, Lagos",
    phone: "+2349111871249",
  },
  {
    id: 3,
    brand: "ci",
    name: "Caritas Inn Igbobi",
    label: "Igbobi",
    url: "https://www.igbobi.caritasinn.com/",
    address: "Caritas Inn, Igbobi, WAEC Bus Stop, Igbobi College Rd, beside First Bank, Yaba, Lagos 101245, Lagos",
    phone: "+2348126955544",
  },
  {
    id: 4,
    brand: "ci",
    name: "Caritas Inn Ilasan",
    label: "Ilasan",
    url: "https://www.ilasan.caritasinn.com/",
    address: "Caritas Inn, Ilasan, 2 Dr Howard Edafe St, Ilasan, Lagos 106104, Lagos",
    phone: "+2347042798946",
  },
  {
    id: 5,
    brand: "ci",
    name: "Caritas Inn Lekki",
    label: "Lekki, Phase 1",
    url: "https://www.lekki.caritasinn.com/",
    address: "Caritas Inn, Lekki, 3 Ibiyinka Salvador St, off Africa Lane, Lekki Phase I, Lekki 100001, Lagos",
    phone: "+2349125660131",
  },
  {
    id: 6,
    brand: "ci",
    name: "Caritas Inn Yaba",
    label: "Yaba",
    url: "https://www.yaba.caritasinn.com/",
    address: "Caritas Inn, Yaba, 336 Herbert Macaulay Wy, Onike, Lagos 100001, Lagos",
    phone: "+2349122649648",
  },
];

export const branchesOf = (brand) => BRANCHES.filter((branch) => branch.brand === brand);
