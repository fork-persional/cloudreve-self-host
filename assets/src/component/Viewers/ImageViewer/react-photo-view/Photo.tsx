import { grey } from "@mui/material/colors";
import type LivePhotosKitTypes from "livephotoskit";
import React, { useEffect } from "react";
import { getFileEntityUrl, getFileInfo } from "../../../../api/api.ts";
import { EntityType, FileResponse, Metadata } from "../../../../api/explorer.ts";
import { useAppDispatch } from "../../../../redux/hooks.ts";
import { getFileLinkedUri } from "../../../../util";
import { LRUCache } from "../../../../util/lru.ts";
import FacebookCircularProgress from "../../../Common/CircularProgress.tsx";
import useMountedRef from "./hooks/useMountedRef";
import "./Photo.less";
import type { BrokenElementParams } from "./types";

export interface IPhotoLoadedParams {
  loaded?: boolean;
  naturalWidth?: number;
  naturalHeight?: number;
  broken?: boolean;
}

export interface IPhotoProps extends React.HTMLAttributes<HTMLElement> {
  file: FileResponse;
  version?: string;
  loaded: boolean;
  broken: boolean;
  isActive?: boolean;
  onPhotoLoad: (params: IPhotoLoadedParams) => void;
  loadingElement?: JSX.Element;
  brokenElement?: JSX.Element | ((photoProps: BrokenElementParams) => JSX.Element);
}

// Global LRU cache for HEIC conversions (capacity: 50 images)
const heicConversionCache = new LRUCache<string, string>(50);

export default function Photo({
  file,
  version,
  loaded,
  broken,
  isActive = true,
  className,
  onPhotoLoad,
  loadingElement,
  brokenElement,
  ...restProps
}: IPhotoProps) {
  const mountedRef = useMountedRef();
  const dispatch = useAppDispatch();
  const [imageSrc, setImageSrc] = React.useState<string | undefined>(undefined);
  const playerRef = React.useRef<LivePhotosKitTypes.Player | null>(null);
  const fetchStartedRef = React.useRef(false);

  // Helper function to check if file is HEIC/HEIF based on extension
  const isHeicFile = (fileName: string): boolean => {
    const extension = fileName.toLowerCase().split(".").pop();
    return extension === "heic" || extension === "heif";
  };

  // Helper function to convert HEIC to JPG with caching (lazy-loads heic-to ~1.8 MB only when needed)
  const convertHeicToJpg = async (imageUrl: string, cacheKey: string): Promise<string> => {
    const cachedUrl = heicConversionCache.get(cacheKey);
    if (cachedUrl) {
      return cachedUrl;
    }

    try {
      const [{ heicTo, isHeic }, response] = await Promise.all([import("heic-to"), fetch(imageUrl)]);
      const blob = await response.blob();
      const fileObj = new File([blob], "image", { type: blob.type });
      const isHeicBlob = await isHeic(fileObj);

      if (isHeicBlob) {
        const jpgBlob = await heicTo({
          blob: blob,
          type: "image/jpeg",
          quality: 0.92,
        });
        const convertedUrl = URL.createObjectURL(jpgBlob);
        heicConversionCache.set(cacheKey, convertedUrl);
        return convertedUrl;
      } else {
        heicConversionCache.set(cacheKey, imageUrl);
        return imageUrl;
      }
    } catch (error) {
      console.error("Error converting HEIC to JPG:", error);
      throw error;
    }
  };

  useEffect(() => {
    if (fetchStartedRef.current) {
      return;
    }
    let cancelled = false;

    const startFetch = () => {
      if (cancelled || fetchStartedRef.current) {
        return;
      }
      fetchStartedRef.current = true;
      dispatch(
        getFileEntityUrl({
          uris: [getFileLinkedUri(file)],
          entity: version,
        }),
      )
        .then(async (res) => {
          if (cancelled || !mountedRef.current) return;
          const originalUrl = res.urls[0].url;
          const cacheKey = `${file.id}-${version || "default"}`;

          if (isHeicFile(file.name)) {
            try {
              const convertedUrl = await convertHeicToJpg(originalUrl, cacheKey);
              if (cancelled || !mountedRef.current) return;
              setImageSrc(convertedUrl);
              if (file.metadata?.[Metadata.live_photo]) {
                loadLivePhoto(file, convertedUrl);
              }
            } catch (error) {
              console.error("Failed to convert HEIC image:", error);
              if (!cancelled && mountedRef.current) {
                onPhotoLoad({ broken: true });
              }
            }
          } else {
            setImageSrc(originalUrl);
            if (file.metadata?.[Metadata.live_photo]) {
              loadLivePhoto(file, originalUrl);
            }
          }
        })
        .catch(() => {
          if (!cancelled && mountedRef.current) {
            onPhotoLoad({ broken: true });
          }
        });
    };

    // Prioritize the active photo immediately; defer adjacent preloads so slow uploads aren't saturated.
    if (isActive) {
      startFetch();
      return () => {
        cancelled = true;
      };
    }

    const timer = window.setTimeout(startFetch, 600);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isActive]);

  const loadLivePhoto = async (file: FileResponse, imgUrl: string) => {
    if (!file.metadata?.[Metadata.live_photo]) {
      return;
    }

    try {
      const [LivePhotosKit, fileExtended] = await Promise.all([
        import("livephotoskit"),
        dispatch(
          getFileInfo(
            {
              uri: getFileLinkedUri(file),
              extended: true,
            },
            true,
          ),
        ),
      ]);

      // find live photo entity
      const livePhotoEntity = fileExtended?.extended_info?.entities?.find(
        (entity) => entity.type === EntityType.live_photo,
      );

      // get live photo entity url
      const livePhotoEntityUrl = await dispatch(
        getFileEntityUrl({
          uris: [getFileLinkedUri(file)],
          entity: livePhotoEntity?.id,
        }),
      );

      const imgElement = document.getElementById(file.id);
      if (imgElement) {
        const player = LivePhotosKit.Player(imgElement as HTMLElement);
        playerRef.current = player;
        player.photoSrc = imgUrl;
        player.videoSrc = livePhotoEntityUrl.urls[0].url;
        player.proactivelyLoadsVideo = true;
      }
    } catch (e) {
      console.error("Failed to load live photo:", e);
    }
  };

  function handleImageLoaded(e: React.SyntheticEvent<HTMLImageElement>) {
    const { naturalWidth, naturalHeight } = e.target as HTMLImageElement;
    if (mountedRef.current) {
      onPhotoLoad({
        loaded: true,
        naturalWidth,
        naturalHeight,
      });
    }
  }

  function handleImageBroken(e: React.SyntheticEvent<HTMLImageElement>) {
    console.log("handleImageBroken", e);
    if (mountedRef.current) {
      onPhotoLoad({
        broken: true,
      });
    }
  }

  // Clean up object URL when component unmounts or imageSrc changes
  useEffect(() => {
    return () => {
      if (imageSrc && imageSrc.startsWith("blob:")) {
        // Don't revoke cached URLs, let the cache handle cleanup
        // URL.revokeObjectURL(imageSrc);
      }
    };
  }, [imageSrc]);

  const { onMouseDown, onTouchStart, style, ...rest } = restProps;

  // Extract width and height from style if available
  const { width, height, ...restStyle } = style || {};

  useEffect(() => {
    if (playerRef.current) {
      // Convert width and height to numbers, defaulting to 0 if not valid
      const numWidth = typeof width === "number" ? width : 0;
      const numHeight = typeof height === "number" ? height : 0;
      playerRef.current.updateSize(numWidth, numHeight);
    }
  }, [width, height]);

  if (file && !broken) {
    return (
      <>
        {imageSrc && (
          <div onMouseDown={onMouseDown} onTouchStart={onTouchStart} style={{ width, height }}>
            <img
              id={file?.id ?? "photobox-img"}
              className={`PhotoView__Photo${className ? ` ${className}` : ""}`}
              src={imageSrc}
              decoding="async"
              draggable={false}
              onLoad={handleImageLoaded}
              onError={handleImageBroken}
              alt=""
              style={{ width, height, ...restStyle }}
              {...rest}
            />
          </div>
        )}
        {!loaded && (
          <FacebookCircularProgress
            sx={{ position: "relative", top: "-20px", left: "-20px" }}
            fgColor={"#fff"}
            bgColor={grey[800]}
          />
        )}
      </>
    );
  }

  if (brokenElement) {
    return (
      <span className="PhotoView__icon">
        {typeof brokenElement === "function" ? brokenElement({ src: imageSrc ?? "" }) : brokenElement}
      </span>
    );
  }

  return null;
}
