"""Express inverse bind matrices in a common model space for FBX comparisons."""

IDENTITY = (1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)


def multiply(a, b):
    return tuple(sum(a[i + 4*k] * b[j*4 + k] for k in range(4))
                 for j in range(4) for i in range(4))


def local(node):
    if "matrix" in node:
        return node["matrix"]
    x, y, z, w = node.get("rotation", (0, 0, 0, 1))
    sx, sy, sz = node.get("scale", (1, 1, 1))
    return (
        sx*(1-2*(y*y+z*z)), sx*2*(x*y+z*w), sx*2*(x*z-y*w), 0,
        sy*2*(x*y-z*w), sy*(1-2*(x*x+z*z)), sy*2*(y*z+x*w), 0,
        sz*2*(x*z+y*w), sz*2*(y*z-x*w), sz*(1-2*(x*x+y*y)), 0,
        *node.get("translation", (0, 0, 0)), 1,
    )


def inverse(matrix):
    rows = [list(matrix[i::4]) + list(IDENTITY[i::4]) for i in range(4)]
    for k in range(4):
        pivot = max(range(k, 4), key=lambda i: abs(rows[i][k]))
        rows[k], rows[pivot] = rows[pivot], rows[k]
        rows[k] = [v / rows[k][k] for v in rows[k]]
        for i in range(4):
            if i != k:
                rows[i] = [x - rows[i][k]*y for x, y in zip(rows[i], rows[k])]
    return tuple(row[j] for j in range(4, 8) for row in rows)


def mesh_inverses(doc):
    # Blender may rotate the mesh by 90 degrees and put the opposite
    # rotation on the joints. Remove the mesh basis before comparing.
    transforms = {}
    pending = [(i, IDENTITY) for i in doc["scenes"][doc.get("scene", 0)]["nodes"]]
    while pending:
        i, parent = pending.pop()
        node = doc["nodes"][i]
        world = multiply(parent, local(node))
        if "skin" in node:
            transforms.setdefault(node["skin"], []).append(inverse(world))
        pending.extend((j, world) for j in node.get("children", []))
    return transforms
