/** Farming on screen: the pictures of its items. The hoe is used from survival's right click. */
import { ITEM_ART } from '../farm-art';
import { registerItemIcon } from '../item-icons';

for (const [id, paint] of Object.entries(ITEM_ART)) registerItemIcon(id, paint);
