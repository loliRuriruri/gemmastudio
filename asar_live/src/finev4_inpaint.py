import math
import torch
import torch.nn.functional as F


class FineV4InpaintPrepare:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"image": ("IMAGE",), "mask_image": ("IMAGE",), "width": ("INT", {"default": 832}), "height": ("INT", {"default": 1216})}}
    RETURN_TYPES = ("IMAGE", "MASK")
    FUNCTION = "prepare"
    CATEGORY = "FineV4"

    def prepare(self, image, mask_image, width, height):
        if image.shape[:3] != mask_image.shape[:3]:
            raise ValueError("원본과 마스크의 크기가 다릅니다. 이미지를 다시 선택하고 칠해 주세요.")
        mask = (mask_image[..., 0] > 0.5).float()
        if not torch.any(mask):
            raise ValueError("수정할 영역을 칠해 주세요.")
        h, w = image.shape[1:3]
        scale = math.sqrt(width * height / (w * h))
        target = (max(16, round(h * scale / 16) * 16), max(16, round(w * scale / 16) * 16))
        if max(target) > 8192:
            raise ValueError("너무 긴 이미지입니다. 원본을 잘라서 사용해 주세요.")
        pixels = F.interpolate(image.movedim(-1, 1), size=target, mode="bilinear", align_corners=False).movedim(1, -1)
        mask = F.interpolate(mask.unsqueeze(1), size=target, mode="nearest")[:, 0]
        return pixels, mask


class FineV4InpaintComposite:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"original": ("IMAGE",), "mask_image": ("IMAGE",), "generated": ("IMAGE",), "feather": ("INT", {"default": 8, "min": 0, "max": 64})}}
    RETURN_TYPES = ("IMAGE",)
    FUNCTION = "composite"
    CATEGORY = "FineV4"

    def composite(self, original, mask_image, generated, feather):
        if original.shape[:3] != mask_image.shape[:3]:
            raise ValueError("원본과 마스크의 크기가 다릅니다.")
        generated = F.interpolate(generated.movedim(-1, 1), size=original.shape[1:3], mode="bilinear", align_corners=False).movedim(1, -1)
        mask = (mask_image[..., :1] > 0.5).to(original)
        alpha = mask
        if feather:
            alpha = mask * F.avg_pool2d(mask.movedim(-1, 1), 2 * feather + 1, stride=1, padding=feather).movedim(1, -1)
        result = original * (1 - alpha) + generated.to(original) * alpha
        return (torch.where(mask.bool(), result, original),)


NODE_CLASS_MAPPINGS = {"FineV4InpaintPrepare": FineV4InpaintPrepare, "FineV4InpaintComposite": FineV4InpaintComposite}
