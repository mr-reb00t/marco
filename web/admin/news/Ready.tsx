import { BrandMark } from '../components/BrandMark';
import { Icon } from '../components/icons';

/** The picture of the goodbye slide of every version. */
export function Ready() {
  return (
    <div class="nd-ready">
      <BrandMark size={132} />
      <span>
        <Icon name="check" size={22} />
      </span>
    </div>
  );
}
