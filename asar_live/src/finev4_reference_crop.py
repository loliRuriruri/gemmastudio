import math

class FineV4ReferenceCrop:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"image": ("IMAGE",), **{key: ("FLOAT", {"default": value, "min": 0, "max": 100}) for key, value in [("x",15),("y",0),("width",70),("height",65)]}}}
    RETURN_TYPES = ("IMAGE",)
    FUNCTION = "crop"
    CATEGORY = "FineV4/reference"
    def crop(self, image, x, y, width, height):
        vals = [x,y,width,height]
        if not all(math.isfinite(v) for v in vals) or min(x,y)<0 or min(width,height)<=0 or x+width>100 or y+height>100:
            raise ValueError("Reference crop must stay inside the image")
        h,w = image.shape[1:3]
        left,top = min(w-1,int(w*x/100)),min(h-1,int(h*y/100))
        cw,ch = max(1,int(w*width/100)),max(1,int(h*height/100))
        return (image[:,top:top+ch,left:left+cw,:].contiguous(),)

NODE_CLASS_MAPPINGS = {"FineV4ReferenceCrop":FineV4ReferenceCrop}
