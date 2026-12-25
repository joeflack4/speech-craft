/** The client part of each feature. One line each. */
import './mode';
import './tutorial';
import './test-creature';
import './creatures';
import './garden';
import './raid';
import './survival';
import './dropped-items';
import './tools';
import './armor';
import './farming';
import './block-picker';
// After the two above, so that E closes a chest without opening something else.
import './containers';
import './animals';
import './thinking';
// Before furniture, so that Y answers a build that is waiting.
import './preview';
import './furniture';
import './weather';
import './pip';
import './lantern';
// Last, so that it sees what the others did with the mouse.
import './sounds';
