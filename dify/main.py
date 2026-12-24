from dify_plugin import DifyPluginEnv, Plugin

# MAX_REQUEST_TIMEOUT is the SDK's own idle limit when Dify runs a plugin serverless. A clip
# takes minutes and the make tool answers within its own budget (loopling/settings.py), so
# the SDK must not end the call before that budget does.
plugin = Plugin(DifyPluginEnv(MAX_REQUEST_TIMEOUT=600))

if __name__ == "__main__":
    plugin.run()
