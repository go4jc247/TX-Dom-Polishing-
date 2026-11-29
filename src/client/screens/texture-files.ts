// The tile faces' textures (John's, R-017), one per face in ui/dominoes.ts. The build gives each one a hashed URL; the
// service worker keeps each the first time it is fetched, like the sounds.

import type { FaceId } from "../ui/dominoes.ts";
import black from "../../../assets/images/textures/black.jpg";
import cream from "../../../assets/images/textures/cream.jpg";
import flowers from "../../../assets/images/textures/flowers.jpg";
import ivory from "../../../assets/images/textures/ivory.jpg";
import marble from "../../../assets/images/textures/marble.jpg";
import navy from "../../../assets/images/textures/navy.jpg";
import white from "../../../assets/images/textures/white.jpg";
import wood from "../../../assets/images/textures/wood.jpg";

export const TEXTURES: Readonly<Record<FaceId, string>> = { ivory, white, cream, wood, navy, black, marble, flowers };
