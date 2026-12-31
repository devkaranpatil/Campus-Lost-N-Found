import Icon from './Icon';

/** Marks an item whose release the principal must also approve. */
const HighValueTag = () => <span className="value-tag"><Icon name="shield" size={12} strokeWidth={2.4} />High value</span>;

export default HighValueTag;
