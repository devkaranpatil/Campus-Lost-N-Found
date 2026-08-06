import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import Button from "../common/Button";
import FormInput from "../common/FormInput";
import {
  CAMPUS_LOCATIONS,
  ITEM_CATEGORIES,
  ITEM_STATUSES,
  type Item,
  type ItemPayload,
  type ItemStatus,
  type ItemType,
} from "../../types/item";

interface ItemFormProps {
  type: ItemType;
  initialItem?: Item;
  submitting?: boolean;
  onSubmit: (payload: ItemPayload) => Promise<void>;
}

const toDateInputValue = (value?: string) => {
  if (!value) return new Date().toISOString().slice(0, 10);
  return new Date(value).toISOString().slice(0, 10);
};

const ItemForm = ({
  type,
  initialItem,
  submitting = false,
  onSubmit,
}: ItemFormProps) => {
  const [title, setTitle] = useState(initialItem?.title || "");
  const [description, setDescription] = useState(
    initialItem?.description || "",
  );
  const [category, setCategory] = useState(
    initialItem?.category || ITEM_CATEGORIES[0],
  );
  const [location, setLocation] = useState(
    initialItem?.location || CAMPUS_LOCATIONS[0],
  );
  const [itemDate, setItemDate] = useState(
    toDateInputValue(initialItem?.itemDate),
  );
  const [status, setStatus] = useState<ItemStatus>(
    initialItem?.status || "OPEN",
  );
  const [contactInfo, setContactInfo] = useState(
    initialItem?.contactInfo || "",
  );
  const [image, setImage] = useState<File | undefined>();
  const [imagePreview, setImagePreview] = useState(
    initialItem?.image?.url || "",
  );
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const submitLocked = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const heading = useMemo(() => {
    if (initialItem) return `Edit ${type.toLowerCase()} report`;
    return type === "LOST" ? "Report a lost item" : "Report a found item";
  }, [initialItem, type]);

  const handleImageChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selectedFile = event.target.files?.[0];
    if (!selectedFile) return;

    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
    }

    const previewUrl = URL.createObjectURL(selectedFile);
    setImage(selectedFile);
    setImagePreview(previewUrl);
    setLocalPreviewUrl(previewUrl);
  };

  const removeImage = () => {
    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
    }

    setImage(undefined);
    setImagePreview("");
    setLocalPreviewUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    if (submitting || submitLocked.current) {
      return;
    }

    submitLocked.current = true;
    try {
      await onSubmit({
        title,
        description,
        type,
        category,
        location,
        itemDate,
        status,
        contactInfo,
        image,
      });
    } finally {
      submitLocked.current = false;
    }
  };

  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-950">{heading}</h1>
        <p className="mt-2 text-sm text-slate-500">
          Add enough detail so another student can recognize the item quickly.
        </p>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="text-sm font-medium text-slate-700">
            Item image
          </label>
          <div className="mt-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4">
            {imagePreview ? (
              <div className="space-y-3">
                <img
                  src={imagePreview}
                  alt="Selected item preview"
                  className="h-56 w-full rounded-lg object-cover"
                />
                <div className="flex gap-3">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Change image
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={removeImage}
                  >
                    Remove
                  </Button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex h-40 w-full flex-col items-center justify-center rounded-lg bg-white text-sm text-slate-500 ring-1 ring-slate-200 transition hover:bg-slate-100"
              >
                <span className="font-medium text-slate-800">
                  Upload an item photo
                </span>
                <span className="mt-1">JPG, PNG, WEBP, or GIF up to 5 MB</span>
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handleImageChange}
              className="hidden"
            />
          </div>
        </div>

        <div className="sm:col-span-2">
          <FormInput
            id="title"
            label="Item title"
            required
            minLength={3}
            maxLength={100}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Black Boat earbuds"
          />
        </div>

        <div className="flex flex-col gap-1.5 text-left">
          <label
            htmlFor="category"
            className="text-sm font-medium text-slate-700"
          >
            Category
          </label>
          <select
            id="category"
            value={category}
            onChange={(event) =>
              setCategory(event.target.value as typeof category)
            }
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
          >
            {ITEM_CATEGORIES.map((itemCategory) => (
              <option key={itemCategory} value={itemCategory}>
                {itemCategory}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5 text-left">
          <label
            htmlFor="location"
            className="text-sm font-medium text-slate-700"
          >
            Campus location
          </label>
          <select
            id="location"
            value={location}
            onChange={(event) =>
              setLocation(event.target.value as typeof location)
            }
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
          >
            {CAMPUS_LOCATIONS.map((campusLocation) => (
              <option key={campusLocation} value={campusLocation}>
                {campusLocation}
              </option>
            ))}
          </select>
        </div>

        <FormInput
          id="itemDate"
          label={type === "LOST" ? "Date lost" : "Date found"}
          type="date"
          required
          value={itemDate}
          onChange={(event) => setItemDate(event.target.value)}
        />

        <div className="flex flex-col gap-1.5 text-left">
          <label
            htmlFor="status"
            className="text-sm font-medium text-slate-700"
          >
            Status
          </label>
          <select
            id="status"
            value={status}
            onChange={(event) => setStatus(event.target.value as ItemStatus)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
          >
            {ITEM_STATUSES.map((itemStatus) => (
              <option key={itemStatus} value={itemStatus}>
                {itemStatus}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2">
          <FormInput
            id="contactInfo"
            label="Contact info"
            required
            maxLength={160}
            value={contactInfo}
            onChange={(event) => setContactInfo(event.target.value)}
            placeholder="Email, phone number, or hostel room"
          />
        </div>

        <div className="flex flex-col gap-1.5 text-left sm:col-span-2">
          <label
            htmlFor="description"
            className="text-sm font-medium text-slate-700"
          >
            Description
          </label>
          <textarea
            id="description"
            required
            minLength={10}
            maxLength={1000}
            rows={6}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Color, brand, unique marks, where exactly it was lost/found..."
            className="resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
          />
        </div>
      </div>

      <div className="flex justify-end">
        <Button type="submit" loading={submitting} disabled={submitting}>
          {initialItem ? "Save changes" : "Create report"}
        </Button>
      </div>
    </form>
  );
};

export default ItemForm;
